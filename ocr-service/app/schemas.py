from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class BoundingBox(StrictModel):
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    width: int = Field(ge=0)
    height: int = Field(ge=0)


class QualityIssue(StrictModel):
    code: str
    severity: Literal["low", "medium", "high", "critical"]
    message: str


class PreprocessingMetadata(StrictModel):
    rotationApplied: float = 0
    deskewAngle: float = 0
    grayscaleApplied: bool = False
    contrastEnhanced: bool = False
    denoiseApplied: bool = False
    adaptiveThresholdApplied: bool = False
    sharpenApplied: bool = False
    borderRemovalApplied: bool = False
    perspectiveCorrected: bool = False
    resolutionNormalized: bool = False


class EvidenceItem(StrictModel):
    type: str = "text"
    text: str
    confidence: float = Field(ge=0, le=1)
    confidenceSource: str
    boundingBox: BoundingBox | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class OcrPage(StrictModel):
    pageNumber: int = Field(ge=1)
    width: int = Field(ge=0)
    height: int = Field(ge=0)
    rotation: float = 0
    strategy: Literal["native_text", "ocr", "hybrid", "empty", "failed"]
    text: str
    confidence: float = Field(ge=0, le=1)
    confidenceSource: str
    qualityScore: float = Field(ge=0, le=1)
    blocks: list[EvidenceItem] = Field(default_factory=list)
    words: list[EvidenceItem] = Field(default_factory=list)
    qualityIssues: list[QualityIssue] = Field(default_factory=list)
    preprocessing: PreprocessingMetadata = Field(default_factory=PreprocessingMetadata)

    @model_validator(mode="after")
    def boxes_are_inside_page(self):
        if self.width <= 0 or self.height <= 0:
            return self
        for item in [*self.blocks, *self.words]:
            box = item.boundingBox
            if box and (box.x + box.width > self.width or box.y + box.height > self.height):
                raise ValueError("Evidence bounding box is outside page dimensions")
        return self


class DocumentSummary(StrictModel):
    pageCount: int = Field(ge=0)
    detectedLanguage: str
    processingStrategy: str
    overallConfidence: float = Field(ge=0, le=1)
    confidenceSource: str
    qualityScore: float = Field(ge=0, le=1)
    requiresReview: bool
    evidenceType: Literal["physical_page_coordinates"] = "physical_page_coordinates"


class ProcessingMessage(StrictModel):
    code: str
    message: str
    pageNumber: int | None = None


class OcrV2Response(StrictModel):
    schemaVersion: Literal["ocr-v2"] = "ocr-v2"
    document: DocumentSummary
    pages: list[OcrPage]
    warnings: list[ProcessingMessage] = Field(default_factory=list)
    errors: list[ProcessingMessage] = Field(default_factory=list)
    processorMetadata: dict[str, Any] = Field(default_factory=dict)
