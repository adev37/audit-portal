import cv2
import numpy as np

from app.schemas import PreprocessingMetadata


def estimate_skew(gray: np.ndarray) -> float:
    edges = cv2.Canny(gray, 50, 150, apertureSize=3)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 180, threshold=100, minLineLength=max(gray.shape[1] // 4, 80), maxLineGap=20)
    if lines is None:
        return 0.0
    angles = []
    for line in lines[:100]:
        x1, y1, x2, y2 = line[0]
        angle = np.degrees(np.arctan2(y2 - y1, x2 - x1))
        if -15 <= angle <= 15:
            angles.append(angle)
    return round(float(np.median(angles)), 2) if angles else 0.0


def _rotate(image: np.ndarray, angle: float) -> np.ndarray:
    height, width = image.shape[:2]
    matrix = cv2.getRotationMatrix2D((width / 2, height / 2), angle, 1.0)
    return cv2.warpAffine(image, matrix, (width, height), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def preprocess_image(image: np.ndarray, rotation_applied: float = 0):
    metadata = PreprocessingMetadata(rotationApplied=rotation_applied)
    current = image.copy()
    if min(current.shape[:2]) < 900:
        scale = 1200 / max(min(current.shape[:2]), 1)
        current = cv2.resize(current, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        metadata.resolutionNormalized = True

    gray = cv2.cvtColor(current, cv2.COLOR_BGR2GRAY) if current.ndim == 3 else current.copy()
    metadata.grayscaleApplied = current.ndim == 3
    skew = estimate_skew(gray)
    if 0.5 <= abs(skew) <= 15:
        gray = _rotate(gray, skew)
        metadata.deskewAngle = skew

    contrast = float(gray.std())
    if contrast < 45:
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        gray = clahe.apply(gray)
        metadata.contrastEnhanced = True

    noise = float(cv2.absdiff(gray, cv2.GaussianBlur(gray, (3, 3), 0)).mean())
    if noise > 10:
        gray = cv2.fastNlMeansDenoising(gray, None, 8, 7, 21)
        metadata.denoiseApplied = True

    tile_size = max(min(gray.shape[:2]) // 8, 1)
    tile_means = [
        float(gray[y:y + tile_size, x:x + tile_size].mean())
        for y in range(0, gray.shape[0], tile_size)
        for x in range(0, gray.shape[1], tile_size)
        if gray[y:y + tile_size, x:x + tile_size].size
    ]
    if tile_means and max(tile_means) - min(tile_means) > 70:
        gray = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15)
        metadata.adaptiveThresholdApplied = True

    blur = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    if 45 <= blur < 130:
        kernel = np.array([[0, -1, 0], [-1, 5, -1], [0, -1, 0]])
        gray = cv2.filter2D(gray, -1, kernel)
        metadata.sharpenApplied = True

    border = max(2, min(gray.shape[:2]) // 100)
    edge_mean = float(np.concatenate([gray[:border, :].ravel(), gray[-border:, :].ravel(), gray[:, :border].ravel(), gray[:, -border:].ravel()]).mean())
    if edge_mean < 45:
        gray[:border, :] = 255
        gray[-border:, :] = 255
        gray[:, :border] = 255
        gray[:, -border:] = 255
        metadata.borderRemovalApplied = True

    return gray, metadata
