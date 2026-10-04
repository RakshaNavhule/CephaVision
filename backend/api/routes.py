import asyncio
import os
import re
import uuid
import csv
import io
import html
import hmac
from io import BytesIO
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Body, Depends, File, Header, UploadFile, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse, RedirectResponse
from backend.services.predictor import (
    AARIZ_LANDMARKS_DEF,
    NoCephalogramDetectedError,
    PredictorConfigurationError,
    get_predictor,
)
from backend.services.preprocessing import validate_and_preprocess
from backend.services.measurements import calculate_measurements
from backend.services.validation import validate_landmarks
from backend.services import store
from backend.services import storage
from backend.services.auth import SESSION_COOKIE, allowed_emails, email_allowed, google_client_id, issue_session, optional_user, private_mode, require_user, verify_google_credential
from backend.services.report_pdf import build_analysis_report
from backend.services.interpretation import HELP_MESSAGE, GroqRequestError, answer_with_groq

router = APIRouter(prefix="/api")
MAX_UPLOAD_BYTES = 10 * 1024 * 1024

BACKEND_DIR = Path(__file__).resolve().parents[1]
UPLOAD_DIR = Path(os.getenv("CEPHAVISION_UPLOAD_DIR", str(BACKEND_DIR / "uploads"))).resolve()
SAMPLES_DIR = BACKEND_DIR / "samples"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
store.init_store()


def _is_unique_violation(exc: Exception) -> bool:
    message = str(exc).lower()
    return "unique constraint failed" in message or "duplicate key value violates unique constraint" in message


@router.get("/auth/config")
def auth_config():
    return {"google_client_id": google_client_id(), "registration_enabled": not private_mode()}


@router.get("/auth/session")
def auth_session(request: Request):
    return {"user": optional_user(request)}


@router.post("/auth/register", status_code=201)
def register_account(payload: dict = Body(...), response: Response = None):
    if private_mode():
        raise HTTPException(status_code=403, detail="Account registration is disabled for this private workspace.")
    email = str(payload.get("email", "")).strip().lower()
    name = str(payload.get("name", "")).strip()
    password = payload.get("password")
    if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if not name or len(name) > 100:
        raise HTTPException(status_code=422, detail="Enter your name (up to 100 characters).")
    if not isinstance(password, str) or len(password) < 12 or len(password) > 128:
        raise HTTPException(status_code=422, detail="Use a password between 12 and 128 characters.")
    if store.get_user_by_email(email):
        raise HTTPException(status_code=409, detail="An account with this email already exists. Sign in instead.")
    try:
        user = store.create_user(email, name, password=password)
    except Exception as exc:
        if _is_unique_violation(exc):
            raise HTTPException(status_code=409, detail="An account with this email already exists. Sign in instead.") from exc
        raise
    return issue_session(user, response)


@router.post("/auth/login")
def login_account(payload: dict = Body(...), response: Response = None):
    email = str(payload.get("email", "")).strip().lower()
    password = payload.get("password")
    if not isinstance(password, str) or not email:
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    user = store.verify_password(email, password)
    if not user:
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    if not email_allowed(user["email"]):
        raise HTTPException(status_code=403, detail="This account is not on the workspace access list.")
    return issue_session(user, response)


@router.post("/auth/google")
def login_with_google(payload: dict = Body(...), response: Response = None):
    credential = payload.get("credential")
    if not isinstance(credential, str) or not credential:
        raise HTTPException(status_code=422, detail="Google did not provide a sign-in credential.")
    claims = verify_google_credential(credential)
    email = str(claims["email"]).strip().lower()
    if not email_allowed(email):
        raise HTTPException(status_code=403, detail="This Google account is not on the workspace access list.")
    user = store.get_user_by_google_sub(str(claims["sub"]))
    if not user:
        if store.get_user_by_email(email):
            raise HTTPException(status_code=409, detail="This email already has a password account. Sign in with that account first.")
        try:
            user = store.create_user(email, str(claims.get("name") or email.split("@")[0]), google_sub=str(claims["sub"]))
        except Exception as exc:
            if _is_unique_violation(exc):
                raise HTTPException(status_code=409, detail="This Google account is already associated with another sign-in.") from exc
            raise
    return issue_session(user, response)


@router.post("/auth/logout")
def logout_account(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        store.delete_session(token)
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, samesite="lax")
    return {"signed_out": True}


@router.get("/health")
def health_check():
    try:
        predictor = get_predictor()
    except PredictorConfigurationError as exc:
        return JSONResponse(status_code=503, content={"status": "degraded", "service": "CephaVision FastAPI Backend", "model_status": "unavailable", "detail": str(exc)})
    return {"status": "healthy", "service": "CephaVision FastAPI Backend", "model_status": predictor.model_info.get("status", "ready"), "model_version": predictor.model_info.get("version")}


def _maintenance_authorized(request: Request) -> None:
    service_account = os.getenv("CEPHAVISION_SCHEDULER_SERVICE_ACCOUNT", "").strip()
    if service_account:
        bearer = request.headers.get("authorization", "")
        if not bearer.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Maintenance authorization failed.")
        try:
            from google.auth.transport.requests import Request as GoogleRequest
            from google.oauth2 import id_token
            audience = os.getenv("CEPHAVISION_SERVICE_URL", "").strip()
            claims = id_token.verify_oauth2_token(bearer[7:], GoogleRequest(), audience=audience)
            if claims.get("email") != service_account or claims.get("email_verified") not in (True, "true"):
                raise ValueError("Unexpected caller identity.")
            return
        except Exception as exc:
            raise HTTPException(status_code=401, detail="Maintenance authorization failed.") from exc
    expected = os.getenv("CEPHAVISION_MAINTENANCE_TOKEN", "")
    supplied = request.headers.get("authorization", "")
    supplied = supplied.removeprefix("Bearer ")
    if not expected or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Maintenance authorization failed.")


@router.post("/internal/maintenance/cleanup")
def cleanup_records(request: Request):
    _maintenance_authorized(request)
    return {"deleted_analyses": store.cleanup_expired()}


@router.post("/internal/maintenance/backup")
def backup_database(request: Request):
    _maintenance_authorized(request)
    database_url = os.getenv("CEPHAVISION_DATABASE_URL", "")
    bucket = os.getenv("R2_BUCKET", "")
    encryption_key = os.getenv("CEPHAVISION_BACKUP_FERNET_KEY", "")
    if not database_url or not bucket or not encryption_key:
        raise HTTPException(status_code=503, detail="Database backup is not configured.")
    try:
        from cryptography.fernet import Fernet
        import subprocess
        dump = subprocess.run(["pg_dump", "--format=custom", "--no-owner", "--dbname", database_url], check=True, capture_output=True).stdout
        encrypted = Fernet(encryption_key.encode()).encrypt(dump)
        client, _ = storage._client()
        import datetime
        key = "backups/cephavision-" + datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + ".dump.enc"
        client.put_object(Bucket=bucket, Key=key, Body=encrypted, ContentType="application/octet-stream")
        return {"stored": True, "key": key}
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Database backup failed.") from exc


@router.get("/model-info")
def get_model_info():
    predictor = get_predictor()
    return {
        "model": predictor.model_info,
        "landmark_definitions": AARIZ_LANDMARKS_DEF
    }


@router.get("/samples")
def get_samples(current_user: dict = Depends(require_user)):
    samples = []
    if os.path.exists(SAMPLES_DIR):
        for f in sorted(os.listdir(SAMPLES_DIR)):
            if f.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')):
                samples.append({
                    "id": f,
                    "filename": f,
                    "url": f"/samples/{f}"
                })
    return {"samples": samples}


@router.get("/samples/{filename}")
def get_sample(filename: str, current_user: dict = Depends(require_user)):
    if not re.fullmatch(r"[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)", filename, re.IGNORECASE):
        raise HTTPException(status_code=404, detail="Sample image not found.")
    path = (SAMPLES_DIR / filename).resolve()
    if path.parent != SAMPLES_DIR.resolve() or not path.is_file():
        raise HTTPException(status_code=404, detail="Sample image not found.")
    from fastapi.responses import FileResponse
    return FileResponse(path)


@router.post("/analyze")
async def analyze_xray(
    request: Request,
    image: Optional[UploadFile] = File(None),
    current_user: dict = Depends(require_user),
):
    target_path = None
    filename = "sample.png"
    sample_id = None
    remote_temp = False

    # Check content-type to parse JSON if sent as JSON body
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        try:
            body = await request.json()
            sample_id = body.get("sample_id")
        except Exception:
            pass

    if image and image.filename:
        ext = os.path.splitext(image.filename)[1].lower()
        if ext not in [".jpg", ".jpeg", ".png", ".webp"]:
            raise HTTPException(
                status_code=400,
                detail="Unsupported image format. Please upload JPG, PNG or WEBP."
            )
        
        filename = f"{uuid.uuid4().hex}{ext}"
        contents = await image.read(MAX_UPLOAD_BYTES + 1)
        if len(contents) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Image exceeds the 10 MB upload limit.")
        local_path = storage.save_upload(current_user["id"], filename, contents, image.content_type or "application/octet-stream", UPLOAD_DIR)
        if local_path:
            target_path = str(local_path)
        else:
            import tempfile
            handle = tempfile.NamedTemporaryFile(prefix="cephavision-infer-", suffix=ext, delete=False)
            handle.write(contents)
            handle.close()
            target_path = handle.name
            remote_temp = True
        
        img_url = f"/uploads/{current_user['id']}/{filename}"

    elif sample_id:
        sample_path = (SAMPLES_DIR / sample_id).resolve()
        if sample_path.parent != SAMPLES_DIR.resolve() or not sample_path.is_file():
            raise HTTPException(status_code=404, detail="Sample image not found.")
        target_path = sample_path
        filename = sample_id
        img_url = f"/samples/{sample_id}"

    else:
        # Fallback to first available sample if neither provided
        samples = [f for f in os.listdir(SAMPLES_DIR) if f.lower().endswith(('.png', '.jpg', '.jpeg', '.webp'))]
        if samples:
            sample_id = samples[0]
            target_path = SAMPLES_DIR / sample_id
            filename = sample_id
            img_url = f"/samples/{sample_id}"

    if not target_path or not os.path.exists(target_path):
        raise HTTPException(
            status_code=400,
            detail="Please upload a cephalometric X-ray or select a sample image."
        )

    try:
        # Preprocessing & Validation
        meta = validate_and_preprocess(target_path)

        # Run Prediction Service
        predictor = get_predictor()
        landmarks, width, height = predictor.predict(target_path)

        # Cephalometric Measurements (Post-Validation status)
        measurements = calculate_measurements(landmarks, validated=False)
        validation = validate_landmarks(landmarks, width, height)

        result = {
            "image": {
                "filename": filename,
                "width": width,
                "height": height,
                "size_bytes": meta["size_bytes"],
                "url": img_url
            },
            "landmarks": landmarks,
            "model": predictor.model_info,
            "measurements": measurements,
            "validation": validation,
            "processing_steps": [
                "Image loaded & validated",
                "Dimensions & contrast normalized",
                "Resized for backbone inference",
                "29 landmark coordinates localized"
            ]
        }
        if remote_temp and target_path and os.path.exists(target_path):
            os.unlink(target_path)
        return result
    except HTTPException:
        if target_path and image and os.path.exists(target_path):
            os.unlink(target_path)
        if image and filename != "sample.png":
            storage.delete_upload(current_user["id"], filename, UPLOAD_DIR)
        raise
    except ValueError as e:
        if target_path and image and os.path.exists(target_path):
            os.unlink(target_path)
        if image and filename != "sample.png": storage.delete_upload(current_user["id"], filename, UPLOAD_DIR)
        raise HTTPException(
            status_code=400,
            detail=str(e),
        ) from e
    except NoCephalogramDetectedError as e:
        if image and target_path and os.path.exists(target_path):
            os.unlink(target_path)
        if image: storage.delete_upload(current_user["id"], filename, UPLOAD_DIR)
        raise HTTPException(status_code=422, detail=str(e)) from e
    except PredictorConfigurationError as e:
        if image and target_path and os.path.exists(target_path):
            os.unlink(target_path)
        if image: storage.delete_upload(current_user["id"], filename, UPLOAD_DIR)
        raise HTTPException(status_code=503, detail=str(e)) from e
    except Exception as e:
        if image and target_path and os.path.exists(target_path):
            os.unlink(target_path)
        if image: storage.delete_upload(current_user["id"], filename, UPLOAD_DIR)
        raise HTTPException(
            status_code=500,
            detail="Landmark detection failed. Check the image and model service logs.",
        ) from e


@router.get("/patients")
def list_patients(current_user: dict = Depends(require_user)):
    return {"patients": store.list_patients(current_user["id"])}


@router.post("/patients", status_code=201)
def add_patient(payload: dict = Body(...), current_user: dict = Depends(require_user)):
    name = str(payload.get("name", "")).strip()
    age, gender = payload.get("age"), payload.get("gender")
    if not name or len(name) > 120:
        raise HTTPException(status_code=422, detail="Enter a patient name up to 120 characters.")
    if age is not None and (not isinstance(age, int) or isinstance(age, bool) or age < 1 or age > 120):
        raise HTTPException(status_code=422, detail="Age must be a whole number from 1 to 120.")
    if gender not in (None, "M", "F", "Other", "Prefer not to say"):
        raise HTTPException(status_code=422, detail="Choose a supported gender value.")
    return {"patient": store.create_patient({"name": name, "age": age, "gender": gender, "owner_id": current_user["id"]})}


@router.put("/patients/{patient_id}")
def update_patient(patient_id: str, payload: dict = Body(...), current_user: dict = Depends(require_user)):
    name = str(payload.get("name", "")).strip()
    age, gender = payload.get("age"), payload.get("gender")
    if not name or len(name) > 120:
        raise HTTPException(status_code=422, detail="Enter a patient name up to 120 characters.")
    if age is not None and (not isinstance(age, int) or isinstance(age, bool) or age < 1 or age > 120):
        raise HTTPException(status_code=422, detail="Age must be a whole number from 1 to 120.")
    if gender not in (None, "M", "F", "Other", "Prefer not to say"):
        raise HTTPException(status_code=422, detail="Choose a supported gender value.")
    patient = store.update_patient(patient_id, {"name": name, "age": age, "gender": gender}, current_user["id"])
    if not patient:
        raise HTTPException(status_code=404, detail="Patient record not found.")
    return {"patient": patient}


@router.get("/analyses")
def list_analyses(patient_id: str | None = None, current_user: dict = Depends(require_user)):
    return {"analyses": store.list_analyses(current_user["id"], patient_id)}


@router.post("/review/validate")
def validate_review(payload: dict = Body(...), current_user: dict = Depends(require_user)):
    landmarks = payload.get("landmarks", [])
    try:
        width, height = int(payload["width"]), int(payload["height"])
        validation = validate_landmarks(landmarks, width, height)
        measurements = calculate_measurements(landmarks)
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail="Image dimensions or landmark coordinates are invalid.") from exc
    return {"validation": validation, "measurements": measurements}


@router.post("/analyses", status_code=201)
def save_analysis(payload: dict = Body(...), current_user: dict = Depends(require_user)):
    if any(key not in payload for key in ("image", "landmarks", "model")):
        raise HTTPException(status_code=422, detail="Image, landmarks, and model data are required.")
    landmarks, image = payload.get("landmarks"), payload.get("image")
    if not isinstance(landmarks, list) or len(landmarks) != 29 or not isinstance(image, dict):
        raise HTTPException(status_code=422, detail="A complete set of 29 landmarks and image metadata are required.")
    try:
        validation = validate_landmarks(landmarks, int(image["width"]), int(image["height"]))
        measurements = calculate_measurements(landmarks)
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail="Image dimensions or landmark coordinates are invalid.") from exc
    if any(warning["severity"] == "error" for warning in validation["warnings"]):
        raise HTTPException(status_code=422, detail="Correct out-of-image or missing landmarks before saving.")
    payload["validation"], payload["measurements"] = validation, measurements
    payload["owner_id"] = current_user["id"]
    if payload.get("patient_id") is not None and not any(patient["id"] == payload["patient_id"] for patient in store.list_patients(current_user["id"])):
        raise HTTPException(status_code=404, detail="Patient record not found.")
    try:
        return {"analysis": store.save_analysis(payload)}
    except Exception as exc:
        if "FOREIGN KEY" in str(exc):
            raise HTTPException(status_code=404, detail="Patient record not found.") from exc
        raise


@router.get("/analyses/{analysis_id}")
def get_analysis(analysis_id: str, current_user: dict = Depends(require_user)):
    analysis = store.get_analysis(analysis_id, current_user["id"])
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    return {"analysis": analysis}


@router.put("/analyses/{analysis_id}")
def update_analysis(analysis_id: str, payload: dict = Body(...), current_user: dict = Depends(require_user)):
    if not isinstance(payload.get("landmarks"), list) or len(payload["landmarks"]) != 29:
        raise HTTPException(status_code=422, detail="A complete set of 29 landmarks is required.")
    current = store.get_analysis(analysis_id, current_user["id"])
    if not current:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    patient_id = payload.get("patient_id", current.get("patient_id"))
    if patient_id is not None and not any(patient["id"] == patient_id for patient in store.list_patients(current_user["id"])):
        raise HTTPException(status_code=404, detail="Patient record not found.")
    validation = validate_landmarks(payload["landmarks"], current["image"]["width"], current["image"]["height"])
    if any(warning["severity"] == "error" for warning in validation["warnings"]):
        raise HTTPException(status_code=422, detail="Correct out-of-image or missing landmarks before saving.")
    payload["validation"] = validation
    payload["measurements"] = calculate_measurements(payload["landmarks"])
    payload["patient_id"] = patient_id
    updated = store.update_analysis(analysis_id, payload, current_user["id"])
    return {"analysis": updated}


@router.get("/corrections")
def get_corrections(status: str | None = None, current_user: dict = Depends(require_user)):
    if status and status not in {"pending", "approved", "rejected"}:
        raise HTTPException(status_code=400, detail="Unknown correction status.")
    all_items = store.list_corrections(current_user["id"])
    items = [item for item in all_items if status is None or item["status"] == status]
    return {"corrections": items, "counts": {state: sum(item["status"] == state for item in all_items) for state in ("pending", "approved", "rejected")}}


@router.post("/corrections/{correction_id}/review")
def review_correction(correction_id: str, payload: dict = Body(...), current_user: dict = Depends(require_user)):
    decision = payload.get("decision")
    if decision not in {"approved", "rejected"}:
        raise HTTPException(status_code=422, detail="Decision must be approved or rejected.")
    item = store.review_correction(correction_id, decision, current_user["id"])
    if not item:
        raise HTTPException(status_code=404, detail="Correction was not found.")
    return {"correction": item}


@router.get("/corrections/export")
def export_approved_corrections(format: str = "json", current_user: dict = Depends(require_user)):
    rows = store.correction_export(current_user["id"])
    if format == "csv":
        output = io.StringIO()
        fields = ["id", "analysis_id", "patient_id", "landmark_id", "before", "after", "created_at", "reviewed_at"]
        writer = csv.DictWriter(output, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({key: row.get(key) for key in fields})
        return StreamingResponse(iter([output.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=cephavision-approved-corrections.csv"})
    if format != "json":
        raise HTTPException(status_code=400, detail="Format must be json or csv.")
    return {"schema": "CephaVision reviewed correction set v1", "count": len(rows), "items": rows}


def _chat_workspace_id(value: str) -> str:
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError) as exc:
        raise HTTPException(status_code=400, detail="Refresh the page to initialize your chat workspace.") from exc


@router.get("/chat/conversations")
def list_chat_conversations(x_workspace_id: str = Header(..., alias="X-Workspace-ID"), current_user: dict = Depends(require_user)):
    workspace_id = _chat_workspace_id(x_workspace_id)
    return {"conversations": store.list_chat_conversations(workspace_id, current_user["id"])}


@router.post("/chat/conversations", status_code=201)
def create_chat_conversation(x_workspace_id: str = Header(..., alias="X-Workspace-ID"), current_user: dict = Depends(require_user)):
    workspace_id = _chat_workspace_id(x_workspace_id)
    return {"conversation": store.create_chat_conversation(workspace_id, current_user["id"])}


@router.get("/chat/conversations/{conversation_id}/messages")
def get_chat_messages(conversation_id: str, x_workspace_id: str = Header(..., alias="X-Workspace-ID"), current_user: dict = Depends(require_user)):
    workspace_id = _chat_workspace_id(x_workspace_id)
    if not store.get_chat_conversation(conversation_id, workspace_id, current_user["id"]):
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return {"messages": store.list_chat_messages(conversation_id)}


@router.post("/chat/conversations/{conversation_id}/messages")
async def post_chat_message(
    conversation_id: str,
    payload: dict = Body(...),
    x_workspace_id: str = Header(..., alias="X-Workspace-ID"),
    current_user: dict = Depends(require_user),
):
    workspace_id = _chat_workspace_id(x_workspace_id)
    conversation = store.get_chat_conversation(conversation_id, workspace_id, current_user["id"])
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    message = payload.get("message")
    if not isinstance(message, str) or not message.strip():
        raise HTTPException(status_code=422, detail="Type a message first.")
    message = message.strip()
    if len(message) > 6000:
        raise HTTPException(status_code=413, detail="Messages are limited to 6,000 characters.")

    if re.match(r"^/help(?:\s|$)", message, re.IGNORECASE):
        answer = HELP_MESSAGE
    else:
        prior = store.list_chat_messages(conversation_id)[-20:]
        history = [{"role": item["role"], "content": item["content"]} for item in prior]
        analysis_id = payload.get("analysis_id")
        if analysis_id is not None and not isinstance(analysis_id, str):
            raise HTTPException(status_code=422, detail="Study context is invalid.")
        try:
            answer = await asyncio.to_thread(answer_with_groq, message, history, analysis_id, current_user["id"])
        except GroqRequestError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    result = store.save_chat_turn(conversation_id, message, answer)
    return {"userMessage": result["user_message"], "assistantMessage": result["assistant_message"], "title": result["title"]}


@router.delete("/chat/conversations/{conversation_id}")
def delete_chat_conversation(conversation_id: str, x_workspace_id: str = Header(..., alias="X-Workspace-ID"), current_user: dict = Depends(require_user)):
    workspace_id = _chat_workspace_id(x_workspace_id)
    if not store.delete_chat_conversation(conversation_id, workspace_id, current_user["id"]):
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return {"deleted": True}


def _interpretation(analysis: dict, question: str = "") -> dict:
    metrics, validation = analysis["measurements"]["metrics"], analysis["validation"]
    findings = []
    if metrics.get("ANB") is not None:
        value = metrics["ANB"]
        if value > 4:
            detail = f"ANB is {value:.1f}° in this pixel-derived estimate. This may be consistent with a relative sagittal discrepancy; confirm the landmarks and selected protocol."
        elif value < 0:
            detail = f"ANB is {value:.1f}° in this pixel-derived estimate. This may be consistent with a reverse sagittal relationship; confirm the landmarks and selected protocol."
        else:
            detail = f"ANB is {value:.1f}° in this pixel-derived estimate. Interpret alongside SNA and SNB after clinician review."
        findings.append({"title": "Sagittal relationship estimate", "detail": detail, "evidence": ["SNA", "SNB", "ANB"]})
    if metrics.get("FMA") is not None:
        findings.append({"title": "Vertical plane estimate", "detail": f"FMA is {metrics['FMA']:.1f}° from the current Frankfort and mandibular-plane landmarks. Compare with a selected reference protocol.", "evidence": ["Porion", "Orbitale", "Gonion", "Menton"]})
    low = validation.get("low_confidence_ids", [])
    if low:
        findings.append({"title": "Landmarks to review", "detail": f"Review the placement of {len(low)} highlighted landmark(s) on the source image before interpreting the measurements.", "evidence": [f"Landmark {item}" for item in low]})
    q = question.lower()
    if any(word in q for word in ("confidence", "uncertain", "certainty", "reliable")):
        summary = (f"Review the placement of highlighted landmark(s) {', '.join(map(str, low))} on the source image before relying on these measurements." if low
                   else "No points were flagged by the review checks. Confirm every landmark position on the source image before relying on these measurements.")
    elif any(word in q for word in ("warning", "validat", "consisten")):
        notes = []
        for item in validation["warnings"]:
            if item.get("code") == "LOW_CONFIDENCE":
                notes.append("Review landmark placement on the source image for points " + ", ".join(map(str, item.get("landmark_ids", []))) + ".")
            else:
                notes.append(item["message"])
        summary = " ".join(notes) or "No out-of-image or overlapping points were flagged, and the landmark set is complete. Confirm anatomical findings against the image."
    elif "anb" in q and metrics.get("ANB") is not None:
        summary = f"ANB is currently estimated at {metrics['ANB']:.1f}°. It is computed as SNA minus SNB using S, N, A, and B. Coordinates are in image pixels and this measure is not clinically validated."
    else:
        summary = " ".join(item["detail"] for item in findings) or "There are not enough detected landmarks for a geometric summary."
    return {"summary": summary, "findings": findings, "validation": validation, "measurements": metrics,
            "mode": "measurement review",
            "disclaimer": "Informational geometric estimates only. Not a diagnosis or treatment recommendation. Verify the image, landmarks, and measurement protocol with a qualified clinician."}


@router.post("/analyses/{analysis_id}/assistant")
def ask_assistant(analysis_id: str, payload: dict = Body(default={}), current_user: dict = Depends(require_user)):
    analysis = store.get_analysis(analysis_id, current_user["id"])
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    return {"response": _interpretation(analysis, str(payload.get("question", ""))[:500])}


@router.get("/analyses/{analysis_id}/report", response_class=HTMLResponse)
def analysis_report(analysis_id: str, request: Request, current_user: dict = Depends(require_user)):
    analysis = store.get_analysis(analysis_id, current_user["id"])
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    image = analysis["image"]
    src = html.escape(str(request.base_url).rstrip("/") + str(image.get("url", "")), quote=True)
    metrics = analysis["measurements"]["metrics"]
    rows = "".join("<tr><th>" + html.escape(str(name)) + "</th><td>" + ("—" if value is None else f"{value:.1f}°") + "</td><td>Research estimate; protocol validation pending</td></tr>" for name, value in metrics.items())
    warning_notes = []
    for item in analysis["validation"]["warnings"]:
        if item.get("code") == "LOW_CONFIDENCE":
            ids = ", ".join(map(str, item.get("landmark_ids", [])))
            warning_notes.append(f"Review landmark placement on the image for points {ids}.")
        else:
            warning_notes.append(str(item["message"]))
    warnings = "".join("<li>" + html.escape(note) + "</li>" for note in warning_notes) or "<li>No geometric flags were raised. Confirm anatomical findings against the image.</li>"
    patient_name = "Unassigned study"
    if analysis.get("patient_id"):
        patient = next((item for item in store.list_patients(current_user["id"]) if item["id"] == analysis["patient_id"]), None)
        if patient:
            patient_name = html.escape(str(patient["name"]))
    points = "".join("<tr><td>" + str(int(point["id"])) + "</td><td>" + html.escape(str(point.get("name", ""))) + "</td><td>" + f"{float(point['x']):.1f}, {float(point['y']):.1f}" + "</td></tr>" for point in analysis["landmarks"])
    auto_print = "<script>window.addEventListener('load',()=>setTimeout(()=>window.print(),350))</script>" if request.query_params.get("print") == "1" else ""
    page = """<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CephaVision analysis report</title><style>
      body{font:15px/1.55 Helvetica,Arial,sans-serif;color:#201d2c;background:#f3f1f7;margin:0;padding:28px}main{max-width:980px;margin:auto;background:white;padding:34px;border:1px solid #dedbe7}header{display:flex;justify-content:space-between;border-bottom:2px solid #7965df;padding-bottom:15px}h1{font-size:27px;margin:20px 0 5px}h2{font-size:16px;margin:25px 0 9px;color:#514094}.meta{color:#625d70;font-size:13px;line-height:1.8}img{display:block;max-height:430px;max-width:100%;margin:20px auto;border:1px solid #dedbe7}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:9px;border-bottom:1px solid #e5e2eb}.notice{background:#f2efff;padding:14px;line-height:1.5;font-size:13px}button{background:#7965df;color:white;border:0;border-radius:7px;padding:10px 14px;font:inherit;cursor:pointer}@media print{body{padding:0;background:white}main{border:0;padding:18px;max-width:none}button{display:none}}
      </style></head><body><main><header><strong>CephaVision</strong><span>Cephalometric analysis report</span></header><h1>Analysis report</h1><div class="meta">Analysis ID: """ + html.escape(analysis_id) + "<br>Patient: " + patient_name + "<br>Study: " + html.escape(str(image.get("filename", ""))) + " · " + str(int(image.get("width", 0))) + " × " + str(int(image.get("height", 0))) + " px<br>Created: " + html.escape(str(analysis["created_at"])) + "</div><img src=\"" + src + "\" alt=\"Original cephalometric image\"><h2>Geometric estimates</h2><table><thead><tr><th>Measure</th><th>Value</th><th>Interpretation status</th></tr></thead><tbody>" + rows + "</tbody></table><h2>Review checks</h2><p class=\"meta\">" + str(analysis["validation"]["warning_count"]) + " item(s) flagged for review.</p><ul>" + warnings + "</ul><h2>Landmark coordinates</h2><table><thead><tr><th>ID</th><th>Landmark</th><th>Coordinate (px)</th></tr></thead><tbody>" + points + "</tbody></table><p class=\"notice\">Research estimates are not a diagnosis or treatment recommendation. A qualified clinician must verify the image, landmarks, measurements, and protocol.</p><button onclick=\"window.print()\">Print or save as PDF</button></main>" + auto_print + "</body></html>"
    return HTMLResponse(content=page)


@router.get("/analyses/{analysis_id}/report.pdf")
def analysis_report_pdf(analysis_id: str, include_landmarks: bool = True, include_measurements: bool = True,
                        current_user: dict = Depends(require_user)):
    analysis = store.get_analysis(analysis_id, current_user["id"])
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    image_url = str(analysis.get("image", {}).get("url", ""))
    filename = Path(image_url).name
    temporary_image = False
    if image_url.startswith("/samples/"):
        image_path = SAMPLES_DIR / filename
    elif image_url.startswith("/uploads/"):
        parts = Path(image_url).parts
        if len(parts) == 4 and parts[2] == current_user["id"]:
            try:
                image_path = storage.download_to_temp(current_user["id"], filename, UPLOAD_DIR)
                temporary_image = storage.is_remote()
            except FileNotFoundError as exc:
                raise HTTPException(status_code=404, detail="The source image is unavailable for this report.") from exc
        else:
            raise HTTPException(status_code=404, detail="The source image is unavailable for this report.")
    else:
        raise HTTPException(status_code=404, detail="The source image is unavailable for this report.")
    if not include_landmarks and not include_measurements:
        raise HTTPException(status_code=422, detail="Enable at least one report section in Settings.")
    try:
        pdf = build_analysis_report(analysis, image_path, store.list_patients(current_user["id"]), include_landmarks, include_measurements)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="The source image is unavailable for this report.") from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail="The report could not be generated.") from exc
    finally:
        if temporary_image:
            image_path.unlink(missing_ok=True)
    return StreamingResponse(BytesIO(pdf), media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="CephaVision-{analysis_id}.pdf"'})
