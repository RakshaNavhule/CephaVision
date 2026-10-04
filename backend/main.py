import os
import re
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parents[1]
for env_file in (PROJECT_DIR / ".env", Path(__file__).resolve().parent / ".env"):
    if env_file.is_file():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            key, separator, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip("\"'")
            if separator and key and not key.startswith("#"):
                os.environ.setdefault(key, value)

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from urllib.parse import urlparse
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from backend.api.routes import router
from backend.services import store
from backend.services.auth import allowed_emails, private_mode, require_user
from backend.services import storage

app = FastAPI(
    title="CephaVision API",
    description="Automated Cephalometric Landmark Detection API (Aariz Dataset - 29 Landmarks)",
    version="1.0.0"
    , docs_url=None if private_mode() else "/docs", redoc_url=None if private_mode() else "/redoc"
)

if private_mode() and not allowed_emails():
    raise RuntimeError("CEPHAVISION_PRIVATE_MODE requires CEPHAVISION_ALLOWED_EMAILS to be set.")

# CORS Middleware setup for Vite Frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("CEPHAVISION_ALLOWED_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def same_origin_writes(request: Request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        if origin:
            parsed = urlparse(origin)
            configured = {item.strip() for item in os.getenv("CEPHAVISION_ALLOWED_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",") if item.strip()}
            if parsed.netloc != request.headers.get("host") and origin not in configured:
                return JSONResponse(status_code=403, content={"detail": "Cross-origin writes are not allowed."})
    return await call_next(request)

# Static file mounts
BACKEND_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = Path(os.getenv("CEPHAVISION_UPLOAD_DIR", str(BACKEND_DIR / "uploads"))).resolve()
SAMPLES_DIR = BACKEND_DIR / "samples"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
SAMPLES_DIR.mkdir(parents=True, exist_ok=True)

@app.get("/uploads/{owner_id}/{filename}")
def get_private_upload(owner_id: str, filename: str, current_user: dict = Depends(require_user)):
    if owner_id != current_user["id"] or not re.fullmatch(r"[a-f0-9]{32}\.(?:jpg|jpeg|png|webp)", filename, re.IGNORECASE):
        raise HTTPException(status_code=404, detail="Image not found.")
    try:
        signed = storage.signed_download_url(owner_id, filename, UPLOAD_DIR)
        if signed:
            return RedirectResponse(signed, status_code=302)
        path = storage.download_to_temp(owner_id, filename, UPLOAD_DIR)
        return FileResponse(path, background=None)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Image not found.") from exc


@app.get("/uploads/{filename}")
def get_legacy_upload(filename: str, current_user: dict = Depends(require_user)):
    raise HTTPException(status_code=404, detail="Image not found.")

# Include API Router
app.include_router(router)


@app.get("/samples/{filename}")
def private_sample(filename: str, current_user: dict = Depends(require_user)):
    if not re.fullmatch(r"[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)", filename, re.IGNORECASE):
        raise HTTPException(status_code=404, detail="Image not found.")
    path = (SAMPLES_DIR / filename).resolve()
    if path.parent != SAMPLES_DIR.resolve() or not path.is_file():
        raise HTTPException(status_code=404, detail="Image not found.")
    return FileResponse(path)

FRONTEND_DIST = PROJECT_DIR / "frontend" / "dist"
if FRONTEND_DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}")
    def frontend(path: str, request: Request):
        if path.startswith(("api/", "uploads/", "samples/")):
            raise HTTPException(status_code=404, detail="Not found.")
        index = FRONTEND_DIST / "index.html"
        return FileResponse(index)
else:
    @app.get("/")
    def root():
        return {"message": "CephaVision FastAPI Server Running", "health": "/api/health"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), reload=os.getenv("CEPHAVISION_PRIVATE_MODE") != "true")
