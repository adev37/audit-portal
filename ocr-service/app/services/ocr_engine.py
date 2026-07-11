from functools import lru_cache
import importlib.util
import json
from typing import Any

import numpy as np


class OcrEngineUnavailableError(RuntimeError):
    pass


class PaddleOcrEngine:
    name = "PaddleOCR"

    def __init__(self, language: str = "en"):
        self.language = language
        self._engine = None
        self.version = "unavailable"

    @property
    def available(self) -> bool:
        return importlib.util.find_spec("paddleocr") is not None

    @property
    def ready(self) -> bool:
        try:
            self._load()
            return True
        except OcrEngineUnavailableError:
            return False

    def _load(self):
        if self._engine is not None:
            return self._engine
        if not self.available:
            raise OcrEngineUnavailableError("OCR engine is unavailable")
        try:
            from paddleocr import PaddleOCR
        except Exception as error:
            raise OcrEngineUnavailableError("OCR engine could not be imported") from error
        try:
            import paddleocr
            self.version = getattr(paddleocr, "__version__", "unknown")
        except Exception:
            self.version = "unknown"
        try:
            try:
                self._engine = PaddleOCR(
                    lang=self.language,
                    use_doc_orientation_classify=True,
                    use_doc_unwarping=True,
                    use_textline_orientation=True,
                    enable_mkldnn=False,
                )
            except TypeError:
                self._engine = PaddleOCR(lang=self.language, use_angle_cls=True, show_log=False)
        except Exception as error:
            raise OcrEngineUnavailableError("OCR engine could not be initialized") from error
        return self._engine

    def recognize(self, image) -> tuple[list[dict], dict[str, Any]]:
        engine = self._load()
        if getattr(image, "ndim", 0) == 2:
            image = np.repeat(image[:, :, np.newaxis], 3, axis=2)
        if hasattr(engine, "predict"):
            try:
                results = engine.predict(input=image)
                lines = self._parse_v3(results)
                return lines, {"engine": self.name, "engineVersion": self.version}
            except (AttributeError, TypeError):
                pass
            except Exception as error:
                raise OcrEngineUnavailableError("OCR engine execution failed") from error
        try:
            results = engine.ocr(image, cls=True)
        except Exception as error:
            raise OcrEngineUnavailableError("OCR engine execution failed") from error
        return self._parse_legacy(results), {"engine": self.name, "engineVersion": self.version}

    @staticmethod
    def _payload(item):
        value = getattr(item, "json", item)
        if callable(value):
            value = value()
        if isinstance(value, str):
            value = json.loads(value)
        if isinstance(value, dict) and isinstance(value.get("res"), dict):
            value = value["res"]
        return value if isinstance(value, dict) else {}

    def _parse_v3(self, results) -> list[dict]:
        lines = []
        for item in results or []:
            payload = self._payload(item)
            polygons = payload.get("rec_polys")
            if polygons is None or len(polygons) == 0:
                polygons = payload.get("dt_polys")
            polygons = [] if polygons is None else polygons
            texts = payload.get("rec_texts")
            scores = payload.get("rec_scores")
            texts = [] if texts is None else texts
            scores = [] if scores is None else scores
            for polygon, text, score in zip(polygons, texts, scores):
                lines.append({"polygon": polygon.tolist() if hasattr(polygon, "tolist") else polygon, "text": str(text), "confidence": float(score)})
        return lines

    @staticmethod
    def _parse_legacy(results) -> list[dict]:
        page = results[0] if results and len(results) == 1 and isinstance(results[0], list) else results
        lines = []
        for item in page or []:
            if not item or len(item) < 2:
                continue
            polygon, recognition = item[0], item[1]
            if not recognition or len(recognition) < 2:
                continue
            lines.append({"polygon": polygon, "text": str(recognition[0]), "confidence": float(recognition[1])})
        return lines


@lru_cache
def get_ocr_engine(language: str = "en") -> PaddleOcrEngine:
    return PaddleOcrEngine(language)
