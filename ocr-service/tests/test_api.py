from io import BytesIO

import fitz
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from fastapi.testclient import TestClient

from app.main import app, get_engine
from app.services.image_preprocessing import preprocess_image
from app.services.quality_service import analyze_image_quality
from tests.conftest import UnavailableEngine


def image_bytes(kind="PNG", blank=False, blurred=False):
    image = Image.new("RGB", (900, 1200), "white")
    if not blank:
        draw = ImageDraw.Draw(image)
        draw.rectangle((20, 20, 500, 100), fill="black")
        draw.text((35, 40), "Synthetic receipt 123", fill="white")
    if blurred:
        image = image.filter(ImageFilter.GaussianBlur(radius=14))
    output = BytesIO()
    image.save(output, format=kind)
    return output.getvalue()


def pdf_bytes(page_count=1, with_text=True):
    document = fitz.open()
    for page_number in range(page_count):
        page = document.new_page(width=612, height=792)
        if with_text:
            searchable_text = (
                "Employee expense report invoice number travel date vendor category amount currency tax subtotal total "
                "approval department cost center project description receipt reference payment method reimbursement policy "
                "manager reviewer status notes mileage accommodation meals transport airfare railway parking toll client meeting "
                "business purpose origin destination attendee allocation account ledger code transaction balance supporting evidence "
                "submitted verified accepted payable processing completed audit compliance financial record synthetic fixture "
            )
            page.insert_textbox(
                fitz.Rect(40, 40, 570, 300),
                searchable_text + str(page_number),
                fontsize=12,
            )
    data = document.tobytes()
    document.close()
    return data


def post(client, headers, data, name="fixture.png", content_type="image/png"):
    return client.post("/v1/ocr", headers=headers, files={"file": (name, data, content_type)})


def test_health_and_ready(client):
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/ready").json()["status"] == "ready"


def test_missing_and_wrong_token_rejected(client):
    payload = image_bytes()
    assert post(client, {}, payload).status_code == 401
    assert post(client, {"X-OCR-Service-Token": "x" * 32}, payload).status_code == 403


def test_image_accepted_and_contract_is_bounded(client, auth_headers):
    response = post(client, auth_headers, image_bytes())
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["schemaVersion"] == "ocr-v2"
    assert body["document"]["pageCount"] == 1
    assert 0 <= body["document"]["overallConfidence"] <= 1
    page = body["pages"][0]
    assert page["strategy"] == "ocr"
    for evidence in page["blocks"] + page["words"]:
        box = evidence["boundingBox"]
        assert 0 <= box["x"] <= page["width"]
        assert 0 <= box["y"] <= page["height"]
        assert box["x"] + box["width"] <= page["width"]
        assert box["y"] + box["height"] <= page["height"]


def test_searchable_pdf_uses_native_extraction(client, auth_headers, configured_app):
    response = post(client, auth_headers, pdf_bytes(), "fixture.pdf", "application/pdf")
    assert response.status_code == 200, response.text
    assert response.json()["pages"][0]["strategy"] == "native_text"
    assert configured_app[2].calls == 0


def test_scanned_pdf_uses_ocr(client, auth_headers, configured_app):
    response = post(client, auth_headers, pdf_bytes(with_text=False), "scan.pdf", "application/pdf")
    assert response.status_code == 200, response.text
    assert response.json()["pages"][0]["strategy"] == "ocr"
    assert configured_app[2].calls == 1


def test_unsupported_type_and_oversize_rejected(client, auth_headers):
    assert post(client, auth_headers, b"not an image", "fixture.txt", "text/plain").status_code == 415
    assert post(client, auth_headers, b"\x89PNG\r\n\x1a\n" + b"0" * (1024 * 1024 + 1)).status_code == 413


def test_page_limit_enforced(client, auth_headers):
    response = post(client, auth_headers, pdf_bytes(4), "many.pdf", "application/pdf")
    assert response.status_code == 422
    assert response.json()["code"] == "PAGE_LIMIT_EXCEEDED"


def test_blank_image_returns_no_text_warning(client, auth_headers, configured_app):
    configured_app[2].lines = []
    response = post(client, auth_headers, image_bytes(blank=True))
    assert response.status_code == 200
    assert response.json()["pages"][0]["strategy"] == "empty"
    assert any(item["code"] == "OCR_NO_TEXT_DETECTED" for item in response.json()["warnings"])


def test_quality_flags_blur_and_rotation_preprocessing():
    blurred = np.asarray(Image.open(BytesIO(image_bytes(blurred=True))))[:, :, ::-1].copy()
    _score, issues, _metrics = analyze_image_quality(blurred)
    assert any(issue.code == "blurred" for issue in issues)

    canvas = np.full((1000, 1000), 255, dtype=np.uint8)
    for y in range(100, 900, 80):
        canvas[y:y + 4, 100:900] = 0
    matrix = __import__("cv2").getRotationMatrix2D((500, 500), 5, 1)
    skewed = __import__("cv2").warpAffine(canvas, matrix, (1000, 1000), borderValue=255)
    _processed, metadata = preprocess_image(skewed)
    assert abs(metadata.deskewAngle) >= 0.5


def test_temp_files_are_removed(client, auth_headers, configured_app):
    response = post(client, auth_headers, image_bytes())
    assert response.status_code == 200
    assert list(configured_app[1].temp_dir.iterdir()) == []


def test_not_ready_and_ocr_failure_are_safe(configured_app, auth_headers):
    application, _settings, _engine = configured_app
    application.dependency_overrides[get_engine] = lambda: UnavailableEngine()
    with TestClient(application, raise_server_exceptions=False) as client:
        ready = client.get("/ready")
        assert ready.status_code == 503
        response = post(client, auth_headers, image_bytes())
        assert response.status_code == 503
        assert response.json() == {"code": "OCR_SERVICE_UNAVAILABLE", "message": "The OCR engine is unavailable."}
