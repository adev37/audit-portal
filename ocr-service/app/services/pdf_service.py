import re
from statistics import mean

import cv2
import fitz
import numpy as np

from app.config import Settings
from app.errors import OcrServiceError
from app.schemas import (
    BoundingBox,
    DocumentSummary,
    EvidenceItem,
    OcrPage,
    OcrV2Response,
    PreprocessingMetadata,
    ProcessingMessage,
    QualityIssue,
)
from app.services.image_preprocessing import preprocess_image
from app.services.layout_service import normalize_ocr_lines, words_from_line
from app.services.quality_service import add_text_quality_issues, analyze_image_quality
from app.services.ocr_engine import OcrEngineUnavailableError


def _printable_ratio(text: str) -> float:
    if not text:
        return 0.0
    return sum(character.isprintable() or character in "\n\t" for character in text) / len(text)


def _repetition_ratio(words: list[str]) -> float:
    if not words:
        return 0.0
    return 1 - len(set(word.lower() for word in words)) / len(words)


def analyze_native_text(text: str, page_area: float, image_coverage: float) -> dict:
    normalized = re.sub(r"\s+", " ", text).strip()
    words = re.findall(r"\b\w+\b", normalized, flags=re.UNICODE)
    printable = _printable_ratio(normalized)
    repetition = _repetition_ratio(words)
    char_density = len(normalized) / max(page_area / 10_000, 1)
    character_score = min(1.0, len(normalized) / 300)
    word_score = min(1.0, len(words) / 45)
    density_score = min(1.0, char_density / 18)
    validation = 0.35 * printable + 0.25 * character_score + 0.20 * word_score + 0.20 * density_score
    if repetition > 0.75 and len(words) > 20:
        validation *= 0.55
    if image_coverage > 0.70 and len(normalized) < 150:
        validation *= 0.70
    validation = round(max(0.0, min(1.0, validation)), 4)
    reliable = len(normalized) >= 40 and len(words) >= 8 and printable >= 0.90 and validation >= 0.78
    return {
        "text": normalized,
        "characters": len(normalized),
        "words": len(words),
        "printableRatio": round(printable, 4),
        "repetitionRatio": round(repetition, 4),
        "textDensity": round(char_density, 4),
        "imageCoverage": round(image_coverage, 4),
        "confidence": validation,
        "reliable": reliable,
    }


def _image_coverage(page: fitz.Page) -> float:
    page_area = max(page.rect.width * page.rect.height, 1)
    covered = 0.0
    try:
        for item in page.get_image_info(xrefs=True):
            bbox = fitz.Rect(item.get("bbox", (0, 0, 0, 0)))
            covered += max(0, bbox.width) * max(0, bbox.height)
    except Exception:
        return 0.0
    return min(1.0, covered / page_area)


def _native_evidence(page: fitz.Page, scale: float, width: int, height: int):
    blocks: list[EvidenceItem] = []
    words: list[EvidenceItem] = []
    for word in page.get_text("words"):
        x0, y0, x1, y1, text = word[:5]
        text = str(text).strip()
        if not text:
            continue
        rect = fitz.Rect(x0, y0, x1, y1)
        if page.rotation:
            rect = rect * page.rotation_matrix
        left = max(0, min(width, round(rect.x0 * scale)))
        top = max(0, min(height, round(rect.y0 * scale)))
        right = max(left, min(width, round(rect.x1 * scale)))
        bottom = max(top, min(height, round(rect.y1 * scale)))
        box = BoundingBox(x=left, y=top, width=right-left, height=bottom-top)
        words.append(EvidenceItem(type="word", text=text, confidence=1, confidenceSource="native_text_validation", boundingBox=box))
    for block in page.get_text("blocks"):
        x0, y0, x1, y1, text = block[:5]
        text = re.sub(r"\s+", " ", str(text)).strip()
        if not text:
            continue
        rect = fitz.Rect(x0, y0, x1, y1)
        if page.rotation:
            rect = rect * page.rotation_matrix
        left = max(0, min(width, round(rect.x0 * scale)))
        top = max(0, min(height, round(rect.y0 * scale)))
        right = max(left, min(width, round(rect.x1 * scale)))
        bottom = max(top, min(height, round(rect.y1 * scale)))
        blocks.append(EvidenceItem(type="text_block", text=text, confidence=1, confidenceSource="native_text_validation", boundingBox=BoundingBox(x=left, y=top, width=right-left, height=bottom-top)))
    return blocks, words


def _render_page(page: fitz.Page, dpi: int) -> np.ndarray:
    pixmap = page.get_pixmap(dpi=dpi, alpha=False, colorspace=fitz.csRGB)
    image = np.frombuffer(pixmap.samples, dtype=np.uint8).reshape(pixmap.height, pixmap.width, pixmap.n)
    return cv2.cvtColor(image, cv2.COLOR_RGB2BGR)


def _weighted_confidence(blocks: list[EvidenceItem], fallback: float = 0) -> float:
    weighted = [(max(len(block.text), 1), block.confidence) for block in blocks if block.text]
    if not weighted:
        return fallback
    return round(sum(weight * confidence for weight, confidence in weighted) / sum(weight for weight, _ in weighted), 4)


def _merge_text(native_text: str, ocr_blocks: list[EvidenceItem]) -> str:
    lines = []
    seen = set()
    for value in [native_text, *[block.text for block in ocr_blocks]]:
        for line in str(value).splitlines():
            normalized = re.sub(r"\s+", " ", line).strip()
            key = normalized.lower()
            if normalized and key not in seen:
                seen.add(key)
                lines.append(normalized)
    return "\n".join(lines)


def process_image_page(image: np.ndarray, engine, page_number: int = 1, rotation: float = 0) -> tuple[OcrPage, dict]:
    quality_score, quality_issues, metrics = analyze_image_quality(image)
    processed, preprocessing = preprocess_image(image, rotation)
    lines, engine_metadata = engine.recognize(processed)
    height, width = processed.shape[:2]
    blocks, words = normalize_ocr_lines(lines, width, height)
    confidence = _weighted_confidence(blocks)
    text = "\n".join(block.text for block in blocks).strip()
    issues = add_text_quality_issues(quality_issues, confidence, bool(text))
    if rotation:
        issues.append(QualityIssue(code="rotated", severity="low", message="Image orientation metadata was corrected before OCR."))
    if preprocessing.deskewAngle:
        issues.append(QualityIssue(code="skewed", severity="medium" if abs(preprocessing.deskewAngle) > 3 else "low", message="Page skew was corrected before OCR."))
    strategy = "ocr" if text else "empty"
    return OcrPage(
        pageNumber=page_number,
        width=width,
        height=height,
        rotation=rotation + preprocessing.deskewAngle,
        strategy=strategy,
        text=text,
        confidence=confidence,
        confidenceSource="paddleocr" if text else "fallback",
        qualityScore=quality_score,
        blocks=blocks,
        words=words,
        qualityIssues=issues,
        preprocessing=preprocessing,
    ), {**engine_metadata, "qualityMetrics": metrics}


def process_pdf(data: bytes, engine, settings: Settings) -> OcrV2Response:
    try:
        document = fitz.open(stream=data, filetype="pdf")
    except Exception as error:
        raise OcrServiceError(422, "PDF_CORRUPTED", "The PDF could not be opened.") from error
    try:
        if document.needs_pass:
            raise OcrServiceError(422, "PDF_PASSWORD_PROTECTED", "Password-protected PDFs are not supported.")
        if document.page_count > settings.max_pages:
            raise OcrServiceError(422, "PAGE_LIMIT_EXCEEDED", "The document exceeds the configured page limit.")

        pages: list[OcrPage] = []
        warnings: list[ProcessingMessage] = []
        errors: list[ProcessingMessage] = []
        engine_versions = set()
        scale = settings.render_dpi / 72

        for page_index in range(document.page_count):
            page = document.load_page(page_index)
            width = max(1, round(page.rect.width * scale))
            height = max(1, round(page.rect.height * scale))
            native_text = page.get_text("text").strip()
            coverage = _image_coverage(page)
            native = analyze_native_text(native_text, page.rect.width * page.rect.height, coverage)
            native_blocks, native_words = _native_evidence(page, scale, width, height)
            if native["reliable"] and not (coverage > 0.75 and native["characters"] < 250):
                native_issues = [QualityIssue(code="rotated", severity="low", message="PDF page rotation metadata is applied during rendering.")] if page.rotation else []
                pages.append(OcrPage(
                    pageNumber=page_index + 1,
                    width=width,
                    height=height,
                    rotation=float(page.rotation),
                    strategy="native_text",
                    text=native_text,
                    confidence=native["confidence"],
                    confidenceSource="native_text_validation",
                    qualityScore=native["confidence"],
                    blocks=[block.model_copy(update={"confidence": native["confidence"]}) for block in native_blocks],
                    words=[word.model_copy(update={"confidence": native["confidence"]}) for word in native_words],
                    qualityIssues=native_issues,
                    preprocessing=PreprocessingMetadata(),
                ))
                continue

            try:
                image = _render_page(page, settings.render_dpi)
                ocr_page, metadata = process_image_page(image, engine, page_index + 1, float(page.rotation))
                engine_versions.add(str(metadata.get("engineVersion", "unknown")))
                if native["characters"] >= 10 and ocr_page.text:
                    combined_blocks = [*native_blocks, *ocr_page.blocks]
                    combined_words = [*native_words, *ocr_page.words]
                    combined_text = _merge_text(native_text, ocr_page.blocks)
                    combined_confidence = _weighted_confidence(combined_blocks, ocr_page.confidence)
                    ocr_page = ocr_page.model_copy(update={
                        "strategy": "hybrid",
                        "text": combined_text,
                        "blocks": combined_blocks,
                        "words": combined_words,
                        "confidence": combined_confidence,
                        "confidenceSource": "hybrid",
                    })
                pages.append(ocr_page)
                if not ocr_page.text:
                    warnings.append(ProcessingMessage(code="OCR_NO_TEXT_DETECTED", message="No readable text was detected on the page.", pageNumber=page_index + 1))
            except (OcrServiceError, OcrEngineUnavailableError):
                raise
            except Exception:
                errors.append(ProcessingMessage(code="OCR_PAGE_FAILED", message="The page could not be processed.", pageNumber=page_index + 1))
                pages.append(OcrPage(
                    pageNumber=page_index + 1,
                    width=width,
                    height=height,
                    rotation=float(page.rotation),
                    strategy="failed",
                    text="",
                    confidence=0,
                    confidenceSource="fallback",
                    qualityScore=0,
                    qualityIssues=[],
                ))

        confidences = [page.confidence for page in pages if page.strategy not in {"empty", "failed"}]
        qualities = [page.qualityScore for page in pages]
        overall_confidence = round(mean(confidences), 4) if confidences else 0
        quality_score = round(mean(qualities), 4) if qualities else 0
        strategies = {page.strategy for page in pages}
        strategy = next(iter(strategies)) if len(strategies) == 1 else "mixed"
        requires_review = bool(errors) or overall_confidence < 0.70 or quality_score < 0.60 or any(
            issue.code in {"empty_page", "blurred", "handwriting_suspected"} and issue.severity in {"high", "critical"}
            for page in pages for issue in page.qualityIssues
        )
        confidence_source = next(iter({page.confidenceSource for page in pages}), "fallback") if len({page.confidenceSource for page in pages}) == 1 else "hybrid"
        return OcrV2Response(
            document=DocumentSummary(
                pageCount=len(pages),
                detectedLanguage=settings.default_language,
                processingStrategy=strategy,
                overallConfidence=overall_confidence,
                confidenceSource=confidence_source,
                qualityScore=quality_score,
                requiresReview=requires_review,
            ),
            pages=pages,
            warnings=warnings,
            errors=errors,
            processorMetadata={
                "processor": "pymupdf+paddleocr",
                "ocrEngine": getattr(engine, "name", "OCR engine"),
                "ocrEngineVersions": sorted(engine_versions),
                "renderDpi": settings.render_dpi,
                "coordinateSystem": "top-left origin; integer pixels in each rendered/preprocessed page image",
            },
        )
    finally:
        document.close()
