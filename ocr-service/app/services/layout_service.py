from collections.abc import Iterable

from app.schemas import BoundingBox, EvidenceItem


def bounding_box_from_polygon(polygon: Iterable, page_width: int, page_height: int) -> BoundingBox:
    points = list(polygon or [])
    xs = [float(point[0]) for point in points if len(point) >= 2]
    ys = [float(point[1]) for point in points if len(point) >= 2]
    if not xs or not ys:
        return BoundingBox(x=0, y=0, width=0, height=0)
    left = max(0, min(page_width, round(min(xs))))
    top = max(0, min(page_height, round(min(ys))))
    right = max(left, min(page_width, round(max(xs))))
    bottom = max(top, min(page_height, round(max(ys))))
    return BoundingBox(x=left, y=top, width=right - left, height=bottom - top)


def words_from_line(text: str, confidence: float, source: str, box: BoundingBox) -> list[EvidenceItem]:
    words = [word for word in text.split() if word]
    if not words:
        return []
    character_total = max(sum(len(word) for word in words), 1)
    cursor = box.x
    result = []
    for index, word in enumerate(words):
        share = len(word) / character_total
        width = box.x + box.width - cursor if index == len(words) - 1 else max(1, round(box.width * share))
        width = max(0, min(width, box.x + box.width - cursor))
        result.append(
            EvidenceItem(
                type="word",
                text=word,
                confidence=confidence,
                confidenceSource=source,
                boundingBox=BoundingBox(x=cursor, y=box.y, width=width, height=box.height),
                metadata={"derivedFromLineBox": True, "boxDerivation": "proportional_subdivision_of_engine_line_box"},
            )
        )
        cursor += width
    return result


def normalize_ocr_lines(lines: list[dict], width: int, height: int):
    blocks: list[EvidenceItem] = []
    words: list[EvidenceItem] = []
    for line in lines:
        text = str(line.get("text", "")).strip()
        if not text:
            continue
        confidence = max(0.0, min(1.0, float(line.get("confidence", 0))))
        box = bounding_box_from_polygon(line.get("polygon", []), width, height)
        block = EvidenceItem(
            type="text_line",
            text=text,
            confidence=confidence,
            confidenceSource="paddleocr",
            boundingBox=box,
        )
        blocks.append(block)
        words.extend(words_from_line(text, confidence, "paddleocr", box))
    return blocks, words
