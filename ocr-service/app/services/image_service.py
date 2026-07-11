from io import BytesIO
from statistics import mean

import cv2
import numpy as np
from PIL import Image, ImageOps

from app.config import Settings
from app.errors import OcrServiceError
from app.schemas import DocumentSummary, OcrV2Response, ProcessingMessage
from app.services.pdf_service import process_image_page


def _exif_rotation(image: Image.Image) -> float:
    orientation = image.getexif().get(274, 1)
    return {3: 180, 6: 90, 8: 270}.get(orientation, 0)


def process_image(data: bytes, engine, settings: Settings) -> OcrV2Response:
    try:
        source = Image.open(BytesIO(data))
        rotation = _exif_rotation(source)
        source = ImageOps.exif_transpose(source).convert("RGB")
        image = cv2.cvtColor(np.asarray(source), cv2.COLOR_RGB2BGR)
    except Exception as error:
        raise OcrServiceError(422, "UNSUPPORTED_DOCUMENT_TYPE", "The image could not be decoded.") from error

    page, metadata = process_image_page(image, engine, 1, rotation)
    warnings = []
    if not page.text:
        warnings.append(ProcessingMessage(code="OCR_NO_TEXT_DETECTED", message="No readable text was detected in the image.", pageNumber=1))
    requires_review = page.confidence < 0.70 or page.qualityScore < 0.60 or not page.text or any(
        issue.code == "handwriting_suspected" for issue in page.qualityIssues
    )
    return OcrV2Response(
        document=DocumentSummary(
            pageCount=1,
            detectedLanguage=settings.default_language,
            processingStrategy=page.strategy,
            overallConfidence=page.confidence,
            confidenceSource=page.confidenceSource,
            qualityScore=page.qualityScore,
            requiresReview=requires_review,
        ),
        pages=[page],
        warnings=warnings,
        errors=[],
        processorMetadata={
            "processor": "pillow+opencv+paddleocr",
            "ocrEngine": metadata.get("engine", getattr(engine, "name", "OCR engine")),
            "ocrEngineVersion": metadata.get("engineVersion", "unknown"),
            "coordinateSystem": "top-left origin; integer pixels in the preprocessed page image",
        },
    )
