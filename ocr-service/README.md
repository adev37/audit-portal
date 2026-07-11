# Document Processing V2 OCR service

This private FastAPI service renders PDFs, validates each page's native text layer,
preprocesses scanned pages and images, and runs PaddleOCR when native text is not
reliable. The Node backend is the only supported caller. It sends file bytes using
multipart form data and authenticates with `X-OCR-Service-Token`; paths and URLs are
never accepted.

## Local setup

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:OCR_SERVICE_TOKEN = "use-the-same-random-token-as-the-backend"
uvicorn app.main:app --host 127.0.0.1 --port 8100
```

PaddleOCR initializes lazily and may download its models the first time readiness or
OCR is requested. `GET /health` only reports that the process is alive. `GET /ready`
returns 503 until PaddleOCR can initialize. This distinction prevents the service
from claiming usable OCR when its native runtime or models are unavailable.

The tested Windows CPU stack is Python 3.11, PaddlePaddle 3.3.1, PaddleOCR 3.7.0,
and PaddleX 3.7.x. The adapter disables oneDNN/MKLDNN for this stack because the
Windows oneDNN executor can raise `ConvertPirAttribute2RuntimeAttribute` with the
current OCR models. GPU mode is not configured by this project. Linux/Docker uses
the same CPU requirements unless the image is intentionally rebuilt with an
official compatible GPU PaddlePaddle wheel.

## API

- `GET /health` — liveness.
- `GET /ready` — OCR engine readiness.
- `POST /v1/ocr` — protected multipart upload. The file field is named `file`.

Supported inputs are PDF, PNG, JPEG and WEBP. File signatures, configured byte size,
and PDF page count are enforced. Processing uses a private temporary directory that
is removed on both success and failure. The service never retains source documents.
Startup removes abandoned `ocr-*` directories under the configured temp root (for
example after an ungraceful process termination). OCR inference runs in a worker
thread behind one service-level lock: liveness remains responsive, while concurrent
requests cannot enter the non-thread-safe Paddle engine simultaneously.

The response uses `schemaVersion: "ocr-v2"`. PDF pages are processed independently
with `native_text`, `ocr`, `hybrid`, `empty`, or `failed` strategies. Evidence boxes
use integer pixel coordinates with origin `(0, 0)` at the top-left of the rendered
or preprocessed page. `x + width <= page.width` and `y + height <= page.height`.
PaddleOCR normally returns line polygons; word boxes split from those line boxes are
marked `metadata.derivedFromLineBox: true` and are approximate.

Native-page confidence comes from text-layer validation. OCR-page confidence is a
text-length-weighted mean of PaddleOCR line confidence. Hybrid confidence combines
the native and OCR evidence with the same weighting. Quality analysis is heuristic
and includes resolution, blur, contrast, exposure, illumination, rotation and skew.
Handwriting is not claimed as supported; suspected handwriting requires review.

## Tests

```powershell
pytest
python -m compileall app
```

Tests inject a deterministic fake OCR engine, so unit tests do not download model
weights. A production readiness check still requires a working PaddleOCR install.

The first real `/ready` downloads the official orientation, unwarping, text-line
orientation, detection, and recognition model groups. Subsequent startup uses the
PaddleX model cache. CPU inference is substantially slower than native PDF text
extraction; benchmark representative multi-page scans and set the backend request
timeout accordingly. HTTP client cancellation does not interrupt native Paddle
inference already executing in the service thread.

## Operational limits

The service intentionally has no URL-fetch or filesystem-path API. Bind it to
loopback for local development or to a private container network, use a high-entropy
token of at least 32 characters, and do not publish port 8100 to the internet.
The Docker image binds inside the container so the backend can reach it on a private
Docker network; do not add a public host-port mapping.
