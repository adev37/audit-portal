import os
from pathlib import Path

os.environ.setdefault("OCR_SERVICE_TOKEN", "unit-test-token-that-is-at-least-32-characters")

import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.main import app, get_engine


class FakeEngine:
    name = "FakeOCR"
    version = "test"
    available = True
    ready = True

    def __init__(self, lines=None):
        self.lines = lines if lines is not None else [
            {
                "polygon": [[20, 20], [280, 20], [280, 70], [20, 70]],
                "text": "Synthetic OCR text",
                "confidence": 0.93,
            }
        ]
        self.calls = 0

    def recognize(self, _image):
        self.calls += 1
        return self.lines, {"engine": self.name, "engineVersion": self.version}


class UnavailableEngine(FakeEngine):
    ready = False

    def recognize(self, _image):
        from app.services.ocr_engine import OcrEngineUnavailableError

        raise OcrEngineUnavailableError("not available")


@pytest.fixture
def fake_engine():
    return FakeEngine()


@pytest.fixture
def configured_app(tmp_path: Path, fake_engine):
    settings = Settings(
        service_token="unit-test-token-that-is-at-least-32-characters",
        max_file_size_mb=1,
        max_pages=3,
        temp_dir=tmp_path / "ocr-temp",
        render_dpi=144,
    )
    settings.temp_dir.mkdir(parents=True, exist_ok=True)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_engine] = lambda: fake_engine
    yield app, settings, fake_engine
    app.dependency_overrides.clear()


@pytest.fixture
def client(configured_app):
    application, _settings, _engine = configured_app
    with TestClient(application, raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture
def auth_headers():
    return {"X-OCR-Service-Token": "unit-test-token-that-is-at-least-32-characters"}
