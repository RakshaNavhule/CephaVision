"""Isolated end-to-end API checks. Never uses the operator's database or uploads."""
from __future__ import annotations

import atexit
import os
import shutil
import tempfile
import uuid
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image

TEST_ROOT = Path(tempfile.mkdtemp(prefix="cephavision-e2e-")).resolve()
os.environ["CEPHAVISION_DB_PATH"] = str(TEST_ROOT / "data" / "e2e.sqlite3")
os.environ["CEPHAVISION_UPLOAD_DIR"] = str(TEST_ROOT / "uploads")
if os.getenv("CEPHAVISION_KEEP_E2E_ARTIFACTS") != "1":
    atexit.register(lambda: shutil.rmtree(TEST_ROOT) if TEST_ROOT.exists() and TEST_ROOT.name.startswith("cephavision-e2e-") else None)

from backend.main import app  # noqa: E402
from backend.api import routes as api_routes  # noqa: E402
from backend.services.predictor import MockPredictor  # noqa: E402

client = TestClient(app)
TEST_EMAIL = f"e2e-{uuid.uuid4().hex[:10]}@example.test"
TEST_PASSWORD = "e2e-long-enough-passphrase"
TEST_USER_ID = None


@pytest.fixture(scope="module", autouse=True)
def signed_in_demo_user():
    global TEST_USER_ID
    response = client.post("/api/auth/register", json={"name": "E2E Owner", "email": TEST_EMAIL, "password": TEST_PASSWORD})
    assert response.status_code == 201, response.text
    assert response.json()["user"]["email"] == TEST_EMAIL
    TEST_USER_ID = response.json()["user"]["id"]


def test_authentication_and_account_isolation():
    anonymous = TestClient(app)
    assert anonymous.get("/api/patients").status_code == 401
    session = client.get("/api/auth/session")
    assert session.status_code == 200 and session.json()["user"]["id"] == TEST_USER_ID
    assert anonymous.post("/api/auth/login", json={"email": TEST_EMAIL, "password": "incorrect password"}).status_code == 401

    other = TestClient(app)
    created = other.post("/api/auth/register", json={"name": "Second User", "email": "second@example.test", "password": "long-enough-passphrase"})
    assert created.status_code == 201, created.text
    assert created.json()["user"]["name"] == "Second User"
    assert other.get("/api/patients").json()["patients"] == []
    assert other.post("/api/auth/register", json={"name": "Second User", "email": "second@example.test", "password": "long-enough-passphrase"}).status_code == 409
    assert other.post("/api/auth/logout").json()["signed_out"] is True
    assert other.get("/api/patients").status_code == 401
    assert other.post("/api/auth/login", json={"email": "second@example.test", "password": "long-enough-passphrase"}).status_code == 200


@pytest.fixture(scope="module")
def saved_analysis():
    health = client.get("/api/health")
    assert health.status_code == 200 and health.json()["model_status"] == "Trained Model"
    model = client.get("/api/model-info")
    assert model.status_code == 200
    assert model.json()["model"]["status"] == health.json()["model_status"]
    assert model.json()["model"]["landmark_count"] == 29

    # Keep the real checkpoint load above as a deployment smoke check, but do
    # not depend on local sample X-rays (which are deliberately excluded from
    # Git because they may contain patient information). The workflow test
    # exercises upload, persistence, review, and reporting with synthetic data.
    image_buffer = BytesIO()
    Image.new("L", (800, 600), color=128).save(image_buffer, format="JPEG")
    test_predictor = MockPredictor()
    test_predictor.model_info = model.json()["model"]
    with patch.object(api_routes, "get_predictor", return_value=test_predictor):
        detected = client.post(
            "/api/analyze",
            files={"image": ("e2e-generated-demo.jpg", image_buffer.getvalue(), "image/jpeg")},
        )
    assert detected.status_code == 200, detected.text
    result = detected.json()
    assert result["model"]["status"] == "Trained Model"
    assert result["image"]["url"].startswith(f"/uploads/{TEST_USER_ID}/")
    assert client.get(result["image"]["url"]).status_code == 200
    assert len(result["landmarks"]) == 29
    assert all(0 <= point["x"] < result["image"]["width"] and 0 <= point["y"] < result["image"]["height"] for point in result["landmarks"])
    assert result["validation"]["confidence_bands"]["mean"] >= 0

    patient = client.post("/api/patients", json={"name": "E2E Test Patient", "age": 18, "gender": "Prefer not to say"})
    assert patient.status_code == 201, patient.text
    patient_id = patient.json()["patient"]["id"]
    edited = client.put(f"/api/patients/{patient_id}", json={"name": "E2E & <Updated>", "age": 19, "gender": "Other"})
    assert edited.status_code == 200 and edited.json()["patient"]["name"] == "E2E & <Updated>"

    saved = client.post("/api/analyses", json={**result, "original_landmarks": result["landmarks"], "patient_id": patient_id})
    assert saved.status_code == 201, saved.text
    record = saved.json()["analysis"]
    return record, result, patient_id


def test_upload_rejects_bad_content_without_orphaning_files():
    before = set(Path(os.environ["CEPHAVISION_UPLOAD_DIR"]).rglob("*.*"))
    response = client.post("/api/analyze", files={"image": ("not-an-image.png", b"not a valid image", "image/png")})
    assert response.status_code == 400
    assert set(Path(os.environ["CEPHAVISION_UPLOAD_DIR"]).rglob("*.*")) == before


def test_persistent_analysis_review_assistant_and_reports(saved_analysis):
    record, result, patient_id = saved_analysis
    analysis_id = record["id"]
    other = TestClient(app)
    assert other.post("/api/auth/register", json={"name": "Private User", "email": "private@example.test", "password": "another-long-passphrase"}).status_code == 201
    assert other.get(f"/api/analyses/{analysis_id}").status_code == 404
    assert other.get(result["image"]["url"]).status_code == 404
    listed = client.get("/api/analyses").json()["analyses"]
    assert any(item["id"] == analysis_id and item["patient_id"] == patient_id for item in listed)

    edited_points = [dict(point) for point in result["landmarks"]]
    edited_points[0]["x"] = min(edited_points[0]["x"] + 1, result["image"]["width"] - 1)
    update = client.put(f"/api/analyses/{analysis_id}", json={"landmarks": edited_points, "patient_id": patient_id})
    assert update.status_code == 200, update.text
    bad_assignment = client.put(f"/api/analyses/{analysis_id}", json={"landmarks": edited_points, "patient_id": "P-NOT-FOUND"})
    assert bad_assignment.status_code == 404
    corrections = client.get("/api/corrections?status=pending").json()["corrections"]
    assert any(item["analysis_id"] == analysis_id for item in corrections)
    correction = next(item for item in corrections if item["analysis_id"] == analysis_id)
    reviewed = client.post(f"/api/corrections/{correction['id']}/review", json={"decision": "approved"})
    assert reviewed.status_code == 200 and reviewed.json()["correction"]["status"] == "approved"
    assert client.get("/api/corrections/export").json()["count"] >= 1
    assert "landmark_id" in client.get("/api/corrections/export?format=csv").text

    answer = client.post(f"/api/analyses/{analysis_id}/assistant", json={"question": "What is the confidence?"})
    assert answer.status_code == 200 and "source image" in answer.json()["response"]["summary"].lower()
    assert "model" not in answer.json()["response"]["summary"].lower()
    assert "confidence" not in answer.json()["response"]["summary"].lower()
    assert "not a diagnosis" in answer.json()["response"]["disclaimer"].lower()

    html_report = client.get(f"/api/analyses/{analysis_id}/report")
    assert html_report.status_code == 200 and "Landmark coordinates" in html_report.text
    assert "E2E &amp; &lt;Updated&gt;" in html_report.text
    assert "model score" not in html_report.text.lower() and "confidence" not in html_report.text.lower()
    pdf = client.get(f"/api/analyses/{analysis_id}/report.pdf")
    assert pdf.status_code == 200 and pdf.headers["content-type"].startswith("application/pdf")
    assert pdf.content.startswith(b"%PDF-") and len(pdf.content) > 5_000
    if os.getenv("CEPHAVISION_KEEP_E2E_ARTIFACTS") == "1":
        (TEST_ROOT / "report-qa.pdf").write_bytes(pdf.content)
    selected = client.get(f"/api/analyses/{analysis_id}/report.pdf?include_landmarks=false&include_measurements=true")
    assert selected.status_code == 200 and selected.content.startswith(b"%PDF-")
    invalid = client.get(f"/api/analyses/{analysis_id}/report.pdf?include_landmarks=false&include_measurements=false")
    assert invalid.status_code == 422
