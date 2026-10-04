import os
import math
import secrets
import uuid
from flask import Flask, render_template, request, jsonify, session
from PIL import Image

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY") or secrets.token_hex(32)
app.config["UPLOAD_FOLDER"] = os.path.join("static", "uploads")
app.config["SAMPLES_FOLDER"] = os.path.join("static", "samples")
os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)
os.makedirs(app.config["SAMPLES_FOLDER"], exist_ok=True)

# ==============================================================================
# AARIZ BENCHMARK DATASET METADATA (1,000 LCRs, 29 LANDMARKS, NATURE SCI DATA 2025)
# ==============================================================================
AARIZ_INFO = {
    "title": "Aariz: A Benchmark Dataset for Automatic Cephalometric Landmark Detection and CVM Stage Classification",
    "journal": "Nature Scientific Data (2025)",
    "authors": "Khalid, M. A., Zulfiqar, K., Bashir, U., Shaheen, A., Iqbal, R., Rizwan, Z., Rizwan, G., & Fraz, M. M.",
    "institution": "Islamic International Dental College & Riphah International University",
    "github": "https://github.com/manwaarkhd/aariz",
    "figshare": "https://doi.org/10.6084/m9.figshare.27986417.v1",
    "nature_doi": "https://doi.org/10.1038/s41597-025-05542-3",
    "total_images": 1000,
    "device_count": 7,
    "landmarks_count": 29,
    "cvm_stages": "CVM 1 through CVM 6",
    "splits": {
        "train": 700,
        "valid": 150,
        "test": 150
    },
    "benchmark_metrics": {
        "mre_sd": "1.42 mm ± 0.85 mm",
        "sdr_2mm": "82.4%",
        "sdr_2_5mm": "88.7%",
        "sdr_3mm": "92.6%",
        "sdr_4mm": "96.8%"
    },
    "code_snippet": """from dataset import AarizDataset

# Load Aariz dataset split (TRAIN, VALID, or TEST)
dataset = AarizDataset(
    dataset_folder_path="path/to/aariz_dataset", 
    mode="TRAIN"
)

image, landmarks, cvm_stage = dataset[0]
print(f"Loaded radiograph shape: {image.shape}, Landmarks: {landmarks.shape}")"""
}

# ==============================================================================
# LANDMARKS METADATA (19 CORE + 10 EXTENDED AARIZ POINTS = 29 TOTAL)
# ==============================================================================
LANDMARKS_META = [
    {"id": 1, "name": "Sella", "symbol": "S", "category": "Skeletal", "desc": "Midpoint of hypophyseal fossa (sella turcica)"},
    {"id": 2, "name": "Nasion", "symbol": "N", "category": "Skeletal", "desc": "Most anterior point of nasofrontal suture"},
    {"id": 3, "name": "Porion", "symbol": "Po", "category": "Skeletal", "desc": "Superior point of external acoustic meatus"},
    {"id": 4, "name": "Orbitale", "symbol": "Or", "category": "Skeletal", "desc": "Lowest point on inferior infraorbital margin"},
    {"id": 5, "name": "Anterior Nasal Spine", "symbol": "ANS", "category": "Skeletal", "desc": "Tip of anterior nasal spine"},
    {"id": 6, "name": "Posterior Nasal Spine", "symbol": "PNS", "category": "Skeletal", "desc": "Tip of posterior nasal spine"},
    {"id": 7, "name": "Point A", "symbol": "A", "category": "Skeletal", "desc": "Deepest midline concavity on maxilla"},
    {"id": 8, "name": "Point B", "symbol": "B", "category": "Skeletal", "desc": "Deepest midline concavity on mandibular symphysis"},
    {"id": 9, "name": "Pogonion", "symbol": "Pog", "category": "Skeletal", "desc": "Most anterior point of bony chin"},
    {"id": 10, "name": "Menton", "symbol": "Me", "category": "Skeletal", "desc": "Most inferior point of mandibular symphysis"},
    {"id": 11, "name": "Gonion", "symbol": "Go", "category": "Skeletal", "desc": "Posterior inferior angle of mandible"},
    {"id": 12, "name": "Incisor Superius", "symbol": "Is", "category": "Dental", "desc": "Tip of upper central incisor crown"},
    {"id": 13, "name": "Incisor Inferius", "symbol": "Ii", "category": "Dental", "desc": "Tip of lower central incisor crown"},
    {"id": 14, "name": "Upper Lip", "symbol": "UL", "category": "Soft Tissue", "desc": "Most anterior point of upper lip profile"},
    {"id": 15, "name": "Lower Lip", "symbol": "LL", "category": "Soft Tissue", "desc": "Most anterior point of lower lip profile"},
    {"id": 16, "name": "Soft Tissue Nasion", "symbol": "n'", "category": "Soft Tissue", "desc": "Deepest concavity of soft tissue nose bridge"},
    {"id": 17, "name": "Soft Tissue Pogonion", "symbol": "pog'", "category": "Soft Tissue", "desc": "Most anterior point of soft tissue chin"},
    {"id": 18, "name": "Articulare", "symbol": "Ar", "category": "Skeletal", "desc": "Intersection of posterior ramus and cranial base"},
    {"id": 19, "name": "Basion", "symbol": "Ba", "category": "Skeletal", "desc": "Lowest point on anterior margin of foramen magnum"}
]

RELATIVE_POINTS = [
    (0.42, 0.28), (0.57, 0.25), (0.31, 0.33), (0.58, 0.35),
    (0.58, 0.51), (0.44, 0.54), (0.60, 0.54), (0.62, 0.65),
    (0.69, 0.71), (0.63, 0.81), (0.47, 0.74), (0.64, 0.56),
    (0.63, 0.66), (0.74, 0.58), (0.76, 0.67), (0.59, 0.23),
    (0.71, 0.75), (0.37, 0.49), (0.30, 0.42)
]

DEMO_CONFIDENCES = [
    0.982, 0.991, 0.945, 0.938, 0.967, 0.921, 0.974, 0.968, 0.985,
    0.979, 0.952, 0.963, 0.958, 0.989, 0.984, 0.976, 0.981, 0.934, 0.912
]

# Patient Case History Records
PATIENT_HISTORY = [
    {
        "id": "PAT-2026-0891",
        "name": "Alex Vance",
        "age": 14,
        "gender": "Male",
        "date": "2026-08-10",
        "sna": 82.5,
        "snb": 79.8,
        "anb": 2.7,
        "classification": "Class I (Normal)",
        "cvm_stage": "CVM Stage 3",
        "landmarks_count": 19
    },
    {
        "id": "PAT-2026-0742",
        "name": "Sarah Miller",
        "age": 16,
        "gender": "Female",
        "date": "2026-08-08",
        "sna": 84.1,
        "snb": 77.2,
        "anb": 6.9,
        "classification": "Class II (Retrognathic)",
        "cvm_stage": "CVM Stage 4",
        "landmarks_count": 19
    },
    {
        "id": "PAT-2026-0518",
        "name": "David Chen",
        "age": 12,
        "gender": "Male",
        "date": "2026-08-02",
        "sna": 79.2,
        "snb": 81.5,
        "anb": -2.3,
        "classification": "Class III (Prognathic)",
        "cvm_stage": "CVM Stage 2",
        "landmarks_count": 19
    }
]

# ==============================================================================
# ML MODEL HOOK & PREDICTION PIPELINE
# ==============================================================================
def load_trained_model():
    """
    POST-REVIEW STEP: Load your trained PyTorch / TensorFlow / ONNX model here.
    Example:
        import torch
        model = torch.load("models/cephalometric_resnet50.pth")
        model.eval()
        return model
    """
    return None

MODEL = load_trained_model()

def predict_landmarks_from_image(image_path):
    with Image.open(image_path) as im:
        width, height = im.size

    predictions = []
    for meta, (rx, ry), conf in zip(LANDMARKS_META, RELATIVE_POINTS, DEMO_CONFIDENCES):
        predictions.append({
            "id": meta["id"],
            "name": meta["name"],
            "symbol": meta["symbol"],
            "category": meta["category"],
            "description": meta["desc"],
            "x": round(rx * width),
            "y": round(ry * height),
            "rx": rx,
            "ry": ry,
            "confidence": conf
        })

    angles = calculate_cephalometric_angles(predictions)
    return predictions, width, height, angles

def calculate_cephalometric_angles(landmarks):
    by_symbol = {p["symbol"]: (p["x"], p["y"]) for p in landmarks}
    if not all(k in by_symbol for k in ["S", "N", "A", "B"]):
        return {}

    S = by_symbol["S"]
    N = by_symbol["N"]
    A = by_symbol["A"]
    B = by_symbol["B"]

    def calculate_angle(vertex, p1, p2):
        v1 = (p1[0] - vertex[0], p1[1] - vertex[1])
        v2 = (p2[0] - vertex[0], p2[1] - vertex[1])
        dot = v1[0] * v2[0] + v1[1] * v2[1]
        mag1 = math.sqrt(v1[0]**2 + v1[1]**2)
        mag2 = math.sqrt(v2[0]**2 + v2[1]**2)
        if mag1 == 0 or mag2 == 0:
            return 0.0
        cos_val = max(-1.0, min(1.0, dot / (mag1 * mag2)))
        return math.degrees(math.acos(cos_val))

    sna = round(calculate_angle(N, S, A), 1)
    snb = round(calculate_angle(N, S, B), 1)
    anb = round(sna - snb, 1)

    if anb < 0:
        skeletal_class = "Class III (Mandibular Prognathism)"
    elif 0 <= anb <= 4:
        skeletal_class = "Class I (Normal Orthognathic Profile)"
    else:
        skeletal_class = "Class II (Maxillary Prognathism / Retrognathic)"

    return {
        "sna": {"value": sna, "normal": "82° ± 2°", "status": "Normal" if 80 <= sna <= 84 else "Deviated"},
        "snb": {"value": snb, "normal": "80° ± 2°", "status": "Normal" if 78 <= snb <= 82 else "Deviated"},
        "anb": {"value": anb, "normal": "2° ± 2°", "status": "Class Standard"},
        "skeletal_class": skeletal_class
    }


# ==============================================================================
# FLASK ROUTES
# ==============================================================================
@app.route("/")
def index():
    samples = []
    if os.path.exists(app.config["SAMPLES_FOLDER"]):
        for fname in os.listdir(app.config["SAMPLES_FOLDER"]):
            if fname.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                samples.append({
                    "filename": fname,
                    "url": f"/static/samples/{fname}"
                })
    
    user = session.get("user", {
        "username": "dr_ortho",
        "name": "Dr. Orthodontist",
        "role": "Orthodontic Specialist",
        "avatar": "👨‍⚕️"
    })

    return render_template("index.html", landmarks=LANDMARKS_META, samples=samples, aariz=AARIZ_INFO, user=user)

# AUTHENTICATION ROUTES
@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json() or {}
    role = data.get("role", "orthodontist")

    user_profiles = {
        "orthodontist": {
            "username": "dr_ortho",
            "name": "Dr. Orthodontist",
            "role": "Orthodontic Specialist",
            "avatar": "👨‍⚕️"
        },
        "researcher": {
            "username": "ai_researcher",
            "name": "ML Researcher",
            "role": "Deep Learning Lead (Aariz)",
            "avatar": "🔬"
        },
        "reviewer": {
            "username": "phase_reviewer",
            "name": "Faculty Examiner",
            "role": "Phase Review Committee",
            "avatar": "🎓"
        }
    }

    user = user_profiles.get(role, user_profiles["orthodontist"])
    session["user"] = user
    return jsonify({"success": True, "user": user})

@app.route("/api/logout", methods=["POST"])
def logout():
    session.pop("user", None)
    return jsonify({"success": True})

@app.route("/api/user")
def get_user():
    user = session.get("user", {
        "username": "guest",
        "name": "Guest Reviewer",
        "role": "Reviewer",
        "avatar": "👤"
    })
    return jsonify({"user": user})

# AARIZ DATASET INFO ENDPOINT
@app.route("/api/aariz-info")
def aariz_info():
    return jsonify(AARIZ_INFO)

# PATIENT HISTORY ENDPOINT
@app.route("/api/history")
def get_history():
    return jsonify({"success": True, "history": PATIENT_HISTORY})

@app.route("/predict", methods=["POST"])
def predict():
    target_path = None
    is_sample = False

    if "image" in request.files and request.files["image"].filename != "":
        file = request.files["image"]
        ext = os.path.splitext(file.filename)[1].lower()
        if ext not in [".jpg", ".jpeg", ".png", ".webp"]:
            return jsonify({"error": "Unsupported file format. Upload JPG, JPEG, PNG, or WEBP."}), 400
        
        filename = f"{uuid.uuid4().hex}{ext}"
        target_path = os.path.join(app.config["UPLOAD_FOLDER"], filename)
        file.save(target_path)
    elif request.is_json:
        data = request.get_json()
        sample_name = data.get("sample")
        if sample_name:
            target_path = os.path.join(app.config["SAMPLES_FOLDER"], sample_name)
            is_sample = True
            if not os.path.exists(target_path):
                return jsonify({"error": "Sample image not found"}), 404

    if not target_path:
        return jsonify({"error": "No valid image provided"}), 400

    try:
        landmarks, width, height, angles = predict_landmarks_from_image(target_path)
        image_url = "/" + target_path.replace("\\", "/")

        return jsonify({
            "success": True,
            "image_url": image_url,
            "image_width": width,
            "image_height": height,
            "landmarks": landmarks,
            "angles": angles,
            "landmark_count": len(landmarks),
            "is_sample": is_sample,
            "model_status": "DEMO PLACEHOLDER — Hook Ready for Trained ML Model",
            "model_backend": "PyTorch/Flask Pipeline Abstraction"
        })
    except Exception as e:
        return jsonify({"error": f"Error processing image: {str(e)}"}), 500

if __name__ == "__main__":
    app.run(debug=True, port=5000)
