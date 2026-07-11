from contextlib import asynccontextmanager
import asyncio
import hmac
import shutil
import tempfile

from fastapi import Depends, FastAPI, File, Header, Request, UploadFile
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from app.config import Settings, get_settings
from app.errors import OcrServiceError
from app.schemas import OcrV2Response
from app.services.image_service import process_image
from app.services.ocr_engine import OcrEngineUnavailableError, get_ocr_engine
from app.services.pdf_service import process_pdf


def get_engine(settings: Settings = Depends(get_settings)):
    return get_ocr_engine(settings.default_language)


def require_internal_token(
    x_ocr_service_token: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
):
    if not x_ocr_service_token:
        raise OcrServiceError(401, "OCR_AUTH_REQUIRED", "Internal OCR authentication is required.")
    if not hmac.compare_digest(x_ocr_service_token, settings.service_token):
        raise OcrServiceError(403, "OCR_AUTH_FAILED", "Internal OCR authentication failed.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.temp_dir.mkdir(parents=True, exist_ok=True)
    for stale in settings.temp_dir.glob("ocr-*"):
        try:
            if stale.is_symlink():
                stale.unlink()
            elif stale.is_dir():
                shutil.rmtree(stale)
        except OSError:
            pass
    app.state.processing_lock = asyncio.Lock()
    yield


app = FastAPI(title="AI Audit Portal OCR Service", version="2.0.0", lifespan=lifespan)


@app.exception_handler(OcrServiceError)
async def ocr_error_handler(_request: Request, error: OcrServiceError):
    return JSONResponse(status_code=error.status_code, content={"code": error.code, "message": error.safe_message})


@app.exception_handler(Exception)
async def unexpected_error_handler(_request: Request, _error: Exception):
    return JSONResponse(status_code=500, content={"code": "OCR_INTERNAL_ERROR", "message": "OCR processing failed."})


@app.get("/health")
async def health():
    return {"status": "ok", "service": "ocr-v2"}


@app.get("/ready")
async def ready(engine=Depends(get_engine)):
    if not engine.ready:
        return JSONResponse(status_code=503, content={"status": "not_ready", "code": "OCR_ENGINE_UNAVAILABLE"})
    return {"status": "ready", "engine": engine.name}


async def _read_bounded_file(file: UploadFile, maximum: int) -> bytes:
    chunks = []
    total = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > maximum:
            raise OcrServiceError(413, "FILE_TOO_LARGE", "The file exceeds the OCR service size limit.")
        chunks.append(chunk)
    if total == 0:
        raise OcrServiceError(422, "OCR_NO_TEXT_DETECTED", "The uploaded file is empty.")
    return b"".join(chunks)


def _detect_type(data: bytes) -> str:
    if data.startswith(b"%PDF-"):
        return "pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image"
    if data.startswith(b"\xff\xd8\xff"):
        return "image"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image"
    raise OcrServiceError(415, "UNSUPPORTED_DOCUMENT_TYPE", "The OCR service does not support this file type.")


@app.post("/v1/ocr", response_model=OcrV2Response, dependencies=[Depends(require_internal_token)])
async def process_document(
    request: Request,
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    engine=Depends(get_engine),
):
    try:
        data = await _read_bounded_file(file, settings.max_file_size_bytes)
        document_type = _detect_type(data)
        with tempfile.TemporaryDirectory(prefix="ocr-", dir=settings.temp_dir):
            try:
                async with request.app.state.processing_lock:
                    if document_type == "pdf":
                        return await run_in_threadpool(process_pdf, data, engine, settings)
                    return await run_in_threadpool(process_image, data, engine, settings)
            except OcrEngineUnavailableError as error:
                raise OcrServiceError(503, "OCR_SERVICE_UNAVAILABLE", "The OCR engine is unavailable.") from error
    finally:
        await file.close()
