# CephaVision — Automated Cephalometric Landmark Detection Research Prototype

**CephaVision** is a local research workspace for automated landmark detection on lateral cephalometric X-rays. It connects the supplied Aariz 29-landmark YOLO pose checkpoint to an interactive React review interface and a FastAPI service.

The active application is the React frontend and `backend/main.py` FastAPI service. The root `app.py`, `templates/`, and `static/` files are an older Flask demonstration and are not part of the Cloud Run image. Follow [DEPLOYMENT.md](DEPLOYMENT.md) for the private hosted setup.

---

## 📁 Project Architecture

```text
cephavision/
│
├── frontend/                     # React + Vite + TypeScript + Tailwind CSS
│   ├── src/
│   │   ├── components/
│   │   │   ├── Navbar.tsx        # Navigation header
│   │   │   ├── ImageViewer.tsx   # Canvas overlay with scaling, zoom, pan & point selection
│   │   │   ├── UploadPanel.tsx   # Image input, metadata & realistic preprocessing state
│   │   │   ├── LandmarkList.tsx  # 29 landmark list with search & confidence scores
│   │   │   ├── MeasurementPanel.tsx # Post-validation cephalometric measurements
│   │   │   └── ModelStatus.tsx   # Prototype model specs card
│   │   ├── pages/
│   │   │   ├── Home.tsx          # Landing screen & workflow steps
│   │   │   ├── Analysis.tsx      # Main workstation interface
│   │   │   └── Methodology.tsx   # Research methodology & benchmark setup
│   │   ├── services/
│   │   │   └── api.ts            # API service client
│   │   ├── App.tsx
│   │   └── index.css             # Tailwind CSS & medical dark design tokens
│   ├── package.json
│   └── vite.config.ts
│
├── backend/                      # Python + FastAPI + Uvicorn
│   ├── main.py                   # FastAPI entry point
│   ├── api/
│   │   └── routes.py             # REST endpoints (/api/analyze, /api/model-info, /api/samples)
│   ├── services/
│   │   ├── preprocessing.py      # Image validation & preprocessing
│   │   ├── predictor.py          # Aariz keypoint schema + trained YOLO pose adapter
│   │   └── measurements.py       # Cephalometric angles (SNA, SNB, ANB, FMA)
│   ├── models/
│   │   └── model.py              # PyTorch ResNet-50 landmark model blueprint
│   ├── datasets/
│   │   └── aariz_dataset.py      # PyTorch AarizDataset loader interface
│   ├── requirements.txt
│   └── tests/test_workflow_e2e.py # Isolated end-to-end API workflow tests
│
├── data/                         # Dataset structure guide
│   └── README.md
│
└── README.md
```

---

## ⚡ Quick Start Guide

### 1. Start FastAPI Backend (Port 8000)
```bash
# Install backend requirements
pip install -r backend/requirements.txt

# Launch FastAPI server
python -m uvicorn backend.main:app --port 8000 --host 127.0.0.1
```

### 2. Start React + Vite Frontend (Port 5173)
```bash
cd frontend

# Install dependencies
npm install

# Start Vite dev server
npm run dev
```

Open browser at **http://localhost:5173/**.

### 3. Run the isolated workflow tests
```bash
pip install -r backend/requirements-dev.txt
python -m pytest backend/tests/test_workflow_e2e.py -q
```

The test suite creates a fresh temporary SQLite database and upload folder for each run. It does not write to `backend/data/cephavision.sqlite3` or `backend/uploads/`.

## Functional boundaries

- Analysis supports JPG, PNG, and WEBP up to 10 MB. Predictions can be reviewed, corrected, and assigned to a locally stored patient record.
- The current geometric calculator implements SNA, SNB, ANB, and FMA. Other entries shown in the measurement categories are not calculated in this build.
- Confidence thresholds and geometry checks are review aids. They do not establish anatomical correctness or clinical probability.
- The interpretation assistant is a local rules-based explanation of saved measurements and checks. It does not independently diagnose from an X-ray.
- Approved corrections can be exported as a research dataset; approval does not retrain or replace the deployed checkpoint.
- PDF reports are generated from saved analyses. Angles are image-pixel estimates without physical calibration and are not clinically validated.
- Account creation and password sign-in use the local SQLite database. Passwords are salted and hashed, sessions use HttpOnly cookies, and patients, studies, chat, and uploaded images are scoped to the signed-in account.
- Google sign-in uses Google Identity Services and verifies the ID token on the backend. Local account registration remains available for development; private deployment disables public registration and allows only the configured email.
- Local registration does not send email verification or password-reset messages. There is no bundled demo account.
- The private demo deployment steps, storage setup, scheduled expiry, and backup procedure are in [DEPLOYMENT.md](DEPLOYMENT.md). Use de-identified/demo images only. This research prototype is not clinically validated.

---

## 🤖 Trained Model Integration

The project now uses the supplied 1024px YOLO11n-Pose checkpoint:

```text
backend/models/weights/cephavision_yolo_pose_best.pt
```

The checkpoint is a single-class pose model (`cephalogram`) with 29 keypoints.
The backend loads it once per process, validates the 29-keypoint schema, runs
inference on CPU by default, and returns coordinates in the original uploaded
image dimensions. Because the training artifacts use right-facing
cephalograms, the predictor tries the native image first and then a horizontal
flip fallback; flipped coordinates are mapped back before reaching the UI.

Optional environment variables:

```text
CEPHAVISION_MODEL_PATH=C:\path\to\best.pt
CEPHAVISION_MODEL_IMGSZ=1024
CEPHAVISION_MODEL_CONFIDENCE=0.25
CEPHAVISION_MODEL_DEVICE=cpu
CEPHAVISION_USE_MOCK=false
```

`CEPHAVISION_USE_MOCK=true` is only for UI development. The normal path never
silently substitutes fabricated landmark coordinates.

### Local accounts and Google sign-in

Email/password accounts are created locally and stored in the SQLite workspace. Add a Web OAuth client ID from Google Cloud Console to the project-root `.env`:

```text
CEPHAVISION_GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
CEPHAVISION_COOKIE_SECURE=false
```

For local development, authorize the exact JavaScript origin you use, such as `http://127.0.0.1:5173` or `http://localhost:5173`, in the Google OAuth client configuration. Restart the backend after editing `.env`. Keep `CEPHAVISION_COOKIE_SECURE=false` for local HTTP; set it to `true` only behind HTTPS.

---

## 🩻 29 Anatomical Landmarks (Aariz Dataset)

The application localizes and visualizes **29 anatomical landmarks**:

1. **A-point (A)** — Innermost point on the contour of the pre-maxilla
2. **Anterior Nasal Spine (ANS)** — Most anterior point of the osseous anterior nasal spine
3. **B-point (B)** — Innermost point on the contour of the mandible
4. **Menton (Me)** — Most inferior point on the mandibular symphysis
5. **Nasion (N)** — Anterior point at the nasal/frontal bone intersection
6. **Orbitale (Or)** — Lowest point on the inferior orbital margin
7. **Pogonion (Pog)** — Most anterior point on the bony chin
8. **Posterior Nasal Spine (PNS)** — Tip of the posterior palatine spine
9. **Pronasale (Pn)** — Most prominent point of the external nose
10. **Ramus (R)** — Most convex point on the exterior mandibular ramus
11. **Sella (S)** — Midpoint of the hypophyseal fossa
12. **Articulare (Ar)** — Intersection of posterior ramus and cranial base
13. **Condylion (Co)** — Most superior posterior point of the mandibular condyle
14. **Gnathion (Gn)** — Midpoint between Pogonion and Menton
15. **Gonion (Go)** — Posterior inferior angle of the mandible
16. **Porion (Po)** — Superior point of the external acoustic meatus
17. **Lower 2nd PM Cusp Tip (LPM)**
18. **Lower Incisor Tip (LIT)**
19. **Lower Molar Cusp Tip (LMT)**
20. **Upper 2nd PM Cusp Tip (UPM)**
21. **Upper Incisor Apex (UIA)**
22. **Upper Incisor Tip (UIT)**
23. **Upper Molar Cusp Tip (UMT)**
24. **Lower Incisor Apex (LIA)**
25. **Labrale Inferius (Li)** — Most prominent point on the lower lip vermilion
26. **Labrale Superius (Ls)** — Most prominent point on the upper lip vermilion
27. **Soft Tissue Nasion (N`)**
28. **Soft Tissue Pogonion (Pog`)**
29. **Subnasale (Sn)** — Junction of columella base and upper lip

---

## 🔄 Model Runtime Behavior

The FastAPI application uses the trained checkpoint by default. If the model
cannot find a cephalogram, the API returns HTTP 422 and the UI shows the real
error; it does not fall back to fixed demo coordinates. Local sample images are
excluded from Git and deployment; upload a de-identified image for analysis.

The model's training logs report final validation pose metrics of approximately
0.905 mAP50-95 and 0.994 mAP50 for the 1024px run. These are checkpoint
validation metrics, not a clinical validation claim for arbitrary uploaded
images.

---

## 🛡️ Scientific Integrity Statement

CephaVision is a research prototype designed for algorithm benchmarking. Demo predictions are clearly marked as **Prototype Model**, and clinical angular measurements are labeled as **Available after model validation** to prevent fabricated clinical values.
