from functools import lru_cache
import os
from pathlib import Path

from pydantic import BaseModel, Field, field_validator


class Settings(BaseModel):
    service_host: str = "127.0.0.1"
    service_port: int = Field(default=8100, ge=1, le=65535)
    service_token: str = Field(min_length=32)
    max_file_size_mb: int = Field(default=20, ge=1, le=100)
    max_pages: int = Field(default=100, ge=1, le=500)
    default_language: str = Field(default="en", min_length=2, max_length=16)
    request_timeout_ms: int = Field(default=120000, ge=1000, le=600000)
    temp_dir: Path = Path("./tmp")
    render_dpi: int = Field(default=200, ge=120, le=400)

    @field_validator("service_host")
    @classmethod
    def local_host_only(cls, value: str) -> str:
        if value not in {"127.0.0.1", "localhost", "::1", "0.0.0.0"}:
            raise ValueError("OCR_SERVICE_HOST must be a local bind address")
        return value

    @property
    def max_file_size_bytes(self) -> int:
        return self.max_file_size_mb * 1024 * 1024


def load_settings() -> Settings:
    service_token = os.getenv("OCR_SERVICE_TOKEN")
    if not service_token:
        raise RuntimeError("OCR_SERVICE_TOKEN is required")
    return Settings(
        service_host=os.getenv("OCR_SERVICE_HOST", "127.0.0.1"),
        service_port=os.getenv("OCR_SERVICE_PORT", "8100"),
        service_token=service_token,
        max_file_size_mb=os.getenv("OCR_MAX_FILE_SIZE_MB", "20"),
        max_pages=os.getenv("OCR_MAX_PAGES", "100"),
        default_language=os.getenv("OCR_DEFAULT_LANGUAGE", "en"),
        request_timeout_ms=os.getenv("OCR_REQUEST_TIMEOUT_MS", "120000"),
        temp_dir=Path(os.getenv("OCR_TEMP_DIR", "./tmp")),
        render_dpi=os.getenv("OCR_RENDER_DPI", "200"),
    )


@lru_cache
def get_settings() -> Settings:
    settings = load_settings()
    settings.temp_dir.mkdir(parents=True, exist_ok=True)
    return settings
