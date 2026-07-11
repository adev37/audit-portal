import cv2
import numpy as np

from app.schemas import QualityIssue


def _issue(code: str, severity: str, message: str) -> QualityIssue:
    return QualityIssue(code=code, severity=severity, message=message)


def analyze_image_quality(image: np.ndarray) -> tuple[float, list[QualityIssue], dict]:
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if image.ndim == 3 else image
    height, width = gray.shape[:2]
    blur_variance = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    contrast = float(gray.std())
    brightness = float(gray.mean())
    min_dimension = min(width, height)
    issues: list[QualityIssue] = []

    if min_dimension < 700:
        issues.append(_issue("low_resolution", "high" if min_dimension < 450 else "medium", "The page resolution is low for reliable OCR."))
    if blur_variance < 55:
        issues.append(_issue("blurred", "high", "The page is significantly blurred."))
    elif blur_variance < 110:
        issues.append(_issue("blurred", "medium", "The page has moderate blur."))
    if contrast < 28:
        issues.append(_issue("low_contrast", "high" if contrast < 18 else "medium", "The page has low foreground/background contrast."))
    if brightness > 238:
        issues.append(_issue("overexposed", "high", "The page is overexposed."))
    if brightness < 35:
        issues.append(_issue("underexposed", "high", "The page is underexposed."))

    tile_means = []
    for y in range(0, height, max(height // 4, 1)):
        for x in range(0, width, max(width // 4, 1)):
            tile = gray[y:min(y + max(height // 4, 1), height), x:min(x + max(width // 4, 1), width)]
            if tile.size:
                tile_means.append(float(tile.mean()))
    illumination_range = max(tile_means, default=brightness) - min(tile_means, default=brightness)
    if illumination_range > 85:
        issues.append(_issue("shadowed", "medium", "Uneven illumination or shadows are present."))

    resolution_score = min(1.0, min_dimension / 1200)
    blur_score = min(1.0, blur_variance / 220)
    contrast_score = min(1.0, contrast / 60)
    exposure_score = max(0.0, 1.0 - abs(brightness - 150) / 150)
    illumination_score = max(0.0, 1.0 - illumination_range / 140)
    score = round(
        0.20 * resolution_score
        + 0.30 * blur_score
        + 0.20 * contrast_score
        + 0.15 * exposure_score
        + 0.15 * illumination_score,
        4,
    )
    return max(0.0, min(1.0, score)), issues, {
        "blurVariance": round(blur_variance, 3),
        "contrastStdDev": round(contrast, 3),
        "meanBrightness": round(brightness, 3),
        "illuminationRange": round(illumination_range, 3),
        "width": width,
        "height": height,
    }


def add_text_quality_issues(issues: list[QualityIssue], confidence: float, has_text: bool):
    result = list(issues)
    if not has_text:
        result.append(_issue("empty_page", "high", "No readable text was detected on this non-empty page."))
    elif confidence < 0.70:
        result.append(_issue("low_text_confidence", "high" if confidence < 0.50 else "medium", "OCR text confidence is below the review threshold."))
    return result
