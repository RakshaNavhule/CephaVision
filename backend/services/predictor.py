import os
import tempfile
from pathlib import Path
from threading import Lock
from typing import List, Dict, Any, Tuple
from PIL import Image

# ==============================================================================
# AARIZ BENCHMARK DATASET — 29 ANATOMICAL LANDMARKS DEFINITIONS
#
# IMPORTANT: this order is the insertion order used by the official Aariz
# annotation configuration and therefore the keypoint order learned by the
# supplied YOLO pose checkpoint. Do not reorder these entries without retraining
# or adding an explicit checkpoint-to-UI mapping.
# ============================================================================== 
AARIZ_LANDMARKS_DEF = [
    {"id": 1, "name": "A-point", "symbol": "A", "category": "Skeletal", "desc": "Innermost point on the contour of the pre-maxilla"},
    {"id": 2, "name": "Anterior Nasal Spine", "symbol": "ANS", "category": "Skeletal", "desc": "Most anterior point of the osseous anterior nasal spine"},
    {"id": 3, "name": "B-point", "symbol": "B", "category": "Skeletal", "desc": "Innermost point on the contour of the mandible"},
    {"id": 4, "name": "Menton", "symbol": "Me", "category": "Skeletal", "desc": "Most inferior point on the mandibular symphysis"},
    {"id": 5, "name": "Nasion", "symbol": "N", "category": "Skeletal", "desc": "Anterior point of the intersection between the nasal and frontal bones"},
    {"id": 6, "name": "Orbitale", "symbol": "Or", "category": "Skeletal", "desc": "Lowest point on the inferior margin of the orbit"},
    {"id": 7, "name": "Pogonion", "symbol": "Pog", "category": "Skeletal", "desc": "Most anterior point on the contour of the bony chin"},
    {"id": 8, "name": "Posterior Nasal Spine", "symbol": "PNS", "category": "Skeletal", "desc": "Tip of the posterior spine of the palatine bone"},
    {"id": 9, "name": "Pronasale", "symbol": "Pn", "category": "Soft Tissue", "desc": "Most prominent point or apex of the external nose"},
    {"id": 10, "name": "Ramus", "symbol": "R", "category": "Skeletal", "desc": "Most convex point on the exterior border of the mandibular ramus"},
    {"id": 11, "name": "Sella", "symbol": "S", "category": "Skeletal", "desc": "Midpoint of the hypophyseal fossa"},
    {"id": 12, "name": "Articulare", "symbol": "Ar", "category": "Skeletal", "desc": "Intersection of the posterior ramus and cranial base"},
    {"id": 13, "name": "Condylion", "symbol": "Co", "category": "Skeletal", "desc": "Most superior posterior point of the mandibular condyle"},
    {"id": 14, "name": "Gnathion", "symbol": "Gn", "category": "Skeletal", "desc": "Midpoint between Pogonion and Menton"},
    {"id": 15, "name": "Gonion", "symbol": "Go", "category": "Skeletal", "desc": "Posterior inferior angle of the mandible"},
    {"id": 16, "name": "Porion", "symbol": "Po", "category": "Skeletal", "desc": "Superior point of the external acoustic meatus"},
    {"id": 17, "name": "Lower 2nd PM Cusp Tip", "symbol": "LPM", "category": "Dental", "desc": "Cusp tip of the lower second premolar"},
    {"id": 18, "name": "Lower Incisor Tip", "symbol": "LIT", "category": "Dental", "desc": "Incisal tip of the lower central incisor"},
    {"id": 19, "name": "Lower Molar Cusp Tip", "symbol": "LMT", "category": "Dental", "desc": "Cusp tip of the lower first molar"},
    {"id": 20, "name": "Upper 2nd PM Cusp Tip", "symbol": "UPM", "category": "Dental", "desc": "Cusp tip of the upper second premolar"},
    {"id": 21, "name": "Upper Incisor Apex", "symbol": "UIA", "category": "Dental", "desc": "Root apex of the upper central incisor"},
    {"id": 22, "name": "Upper Incisor Tip", "symbol": "UIT", "category": "Dental", "desc": "Incisal tip of the upper central incisor"},
    {"id": 23, "name": "Upper Molar Cusp Tip", "symbol": "UMT", "category": "Dental", "desc": "Cusp tip of the upper first molar"},
    {"id": 24, "name": "Lower Incisor Apex", "symbol": "LIA", "category": "Dental", "desc": "Root apex of the lower central incisor"},
    {"id": 25, "name": "Labrale Inferius", "symbol": "Li", "category": "Soft Tissue", "desc": "Most prominent point on the lower lip vermilion"},
    {"id": 26, "name": "Labrale Superius", "symbol": "Ls", "category": "Soft Tissue", "desc": "Most prominent point on the upper lip vermilion"},
    {"id": 27, "name": "Soft Tissue Nasion", "symbol": "N`", "category": "Soft Tissue", "desc": "Point on the soft tissue over nasion"},
    {"id": 28, "name": "Soft Tissue Pogonion", "symbol": "Pog`", "category": "Soft Tissue", "desc": "Soft tissue point over pogonion"},
    {"id": 29, "name": "Subnasale", "symbol": "Sn", "category": "Soft Tissue", "desc": "Junction where the base of the columella meets the upper lip"},
]

# Relative distributions for 29 points
RELATIVE_POSITIONS = [
    (0.60, 0.54), # 1. A-point
    (0.58, 0.51), # 2. ANS
    (0.62, 0.65), # 3. B-point
    (0.63, 0.81), # 4. Menton
    (0.57, 0.25), # 5. Nasion
    (0.58, 0.35), # 6. Orbitale
    (0.69, 0.71), # 7. Pogonion
    (0.44, 0.54), # 8. PNS
    (0.78, 0.58), # 9. Pronasale
    (0.47, 0.74), # 10. Ramus
    (0.42, 0.28), # 11. Sella
    (0.37, 0.49), # 12. Articulare
    (0.34, 0.44), # 13. Condylion
    (0.66, 0.76), # 14. Gnathion
    (0.47, 0.74), # 15. Gonion
    (0.31, 0.33), # 16. Porion
    (0.61, 0.59), # 17. Lower 2nd PM cusp
    (0.63, 0.66), # 18. Lower incisor tip
    (0.56, 0.68), # 19. Lower molar cusp
    (0.61, 0.53), # 20. Upper 2nd PM cusp
    (0.64, 0.62), # 21. Upper incisor apex
    (0.64, 0.56), # 22. Upper incisor tip
    (0.56, 0.57), # 23. Upper molar cusp
    (0.61, 0.73), # 24. Lower incisor apex
    (0.76, 0.67), # 25. Labrale inferius
    (0.74, 0.58), # 26. Labrale superius
    (0.59, 0.23), # 27. Soft tissue nasion
    (0.71, 0.75), # 28. Soft tissue pogonion
    (0.74, 0.49), # 29. Subnasale
]

MOCK_CONFIDENCES = [
    0.98, 0.96, 0.94, 0.91, 0.95, 0.92, 0.97, 0.95, 0.98,
    0.97, 0.93, 0.96, 0.94, 0.98, 0.97, 0.96, 0.97, 0.92, 0.90,
    0.88, 0.89, 0.91, 0.87, 0.95, 0.96, 0.95, 0.94, 0.96, 0.91
]


class BasePredictor:
    """Abstract interface for landmark prediction engines."""
    def predict(self, image_path: str) -> Tuple[List[Dict[str, Any]], int, int]:
        raise NotImplementedError


class PredictorConfigurationError(RuntimeError):
    """Raised when the trained predictor cannot be configured safely."""


class NoCephalogramDetectedError(RuntimeError):
    """Raised when the pose model finds no usable cephalogram instance."""


class MockPredictor(BasePredictor):
    """
    Prototype Predictor Engine for 29 Aariz Cephalometric Landmarks.
    Clearly labeled as Prototype Model.
    """
    def __init__(self):
        self.model_info = {
            "name": "CephaVision Landmark Detector",
            "version": "prototype-v1.0",
            "status": "Prototype Model",
            "architecture": "CNN / ResNet Backbone (Mock Pipeline)",
            "dataset": "Aariz Cephalometric Benchmark (29 Landmarks)",
            "landmark_count": 29
        }

    def predict(self, image_path: str) -> Tuple[List[Dict[str, Any]], int, int]:
        with Image.open(image_path) as img:
            width, height = img.size

        landmarks = []
        for meta, (rx, ry), conf in zip(AARIZ_LANDMARKS_DEF, RELATIVE_POSITIONS, MOCK_CONFIDENCES):
            landmarks.append({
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

        return landmarks, width, height


class UltralyticsPosePredictor(BasePredictor):
    """Adapter for the trained YOLO11 pose checkpoint supplied with the project.

    The checkpoint is a single-class pose model: one ``cephalogram`` instance
    with 29 keypoints. Ultralytics returns keypoints in the original image
    coordinate system, so no frontend-specific scaling or letterbox math is
    performed here.
    """

    def __init__(
        self,
        weights_path: str | os.PathLike[str],
        image_size: int = 1024,
        confidence_threshold: float = 0.25,
        device: str = "cpu",
    ):
        self.weights_path = Path(weights_path).expanduser().resolve()
        self.image_size = image_size
        self.confidence_threshold = confidence_threshold
        self.device = device

        if not self.weights_path.is_file():
            raise PredictorConfigurationError(
                f"Trained model checkpoint not found: {self.weights_path}"
            )

        try:
            from ultralytics import YOLO
        except ImportError as exc:
            raise PredictorConfigurationError(
                "Ultralytics is required to load the trained YOLO pose checkpoint. "
                "Install backend/requirements.txt."
            ) from exc

        try:
            self.model = YOLO(str(self.weights_path))
        except Exception as exc:
            raise PredictorConfigurationError(
                f"Could not load trained model checkpoint {self.weights_path}: {exc}"
            ) from exc

        model_core = getattr(self.model, "model", None)
        keypoint_shape = getattr(model_core, "kpt_shape", None)
        if not keypoint_shape or int(keypoint_shape[0]) != len(AARIZ_LANDMARKS_DEF):
            raise PredictorConfigurationError(
                "Checkpoint keypoint schema does not match CephaVision's 29-landmark contract: "
                f"{keypoint_shape!r}"
            )

        self.model_info = {
            "name": "CephaVision Aariz Pose Detector",
            "version": "trained-yolo11n-pose",
            "status": "Trained Model",
            "architecture": "YOLO11n-Pose (29-keypoint regression)",
            "dataset": "Aariz Cephalometric Benchmark (29 Landmarks)",
            "landmark_count": len(AARIZ_LANDMARKS_DEF),
            "input_size": image_size,
            "confidence_threshold": confidence_threshold,
            "device": device,
            "orientation_normalization": "native orientation, then horizontal-flip fallback",
        }

    def _predict_source(
        self,
        source_path: str,
        width: int,
        height: int,
        mirrored: bool = False,
    ) -> List[Dict[str, Any]] | None:
        try:
            results = self.model.predict(
                source=source_path,
                imgsz=self.image_size,
                conf=self.confidence_threshold,
                device=self.device,
                max_det=1,
                verbose=False,
            )
        except Exception as exc:
            raise RuntimeError(f"Model inference failed: {exc}") from exc

        if not results:
            return None

        result = results[0]
        boxes = getattr(result, "boxes", None)
        keypoints = getattr(result, "keypoints", None)
        if boxes is None or len(boxes) == 0 or keypoints is None or len(keypoints) == 0:
            return None

        # There should be one image-level instance. Select the most confident
        # one defensively in case a future checkpoint emits multiple instances.
        box_index = int(boxes.conf.argmax().item())
        xy = keypoints.xy[box_index].detach().cpu().numpy()
        keypoint_conf = getattr(keypoints, "conf", None)
        if keypoint_conf is not None:
            keypoint_conf = keypoint_conf[box_index].detach().cpu().numpy()
        else:
            # A 2D-keypoint checkpoint may omit visibility/confidence. Keep the
            # API contract honest by using the object confidence in that case.
            object_conf = float(boxes.conf[box_index].item())
            keypoint_conf = [object_conf] * len(AARIZ_LANDMARKS_DEF)

        if len(xy) != len(AARIZ_LANDMARKS_DEF):
            raise PredictorConfigurationError(
                f"Model returned {len(xy)} keypoints; expected {len(AARIZ_LANDMARKS_DEF)}."
            )

        landmarks: List[Dict[str, Any]] = []
        for meta, point, confidence in zip(AARIZ_LANDMARKS_DEF, xy, keypoint_conf):
            x = int(round(float(point[0])))
            y = int(round(float(point[1])))
            if mirrored:
                # The model saw a horizontally flipped copy. Convert its
                # original-image coordinates back before returning to UI/API.
                x = width - 1 - x
            x = max(0, min(width - 1, x))
            y = max(0, min(height - 1, y))
            conf = max(0.0, min(1.0, float(confidence)))
            landmarks.append({
                "id": meta["id"],
                "name": meta["name"],
                "symbol": meta["symbol"],
                "category": meta["category"],
                "description": meta["desc"],
                "x": x,
                "y": y,
                "rx": round(x / width, 6) if width else 0.0,
                "ry": round(y / height, 6) if height else 0.0,
                "confidence": round(conf, 6),
            })

        return landmarks

    def predict(self, image_path: str) -> Tuple[List[Dict[str, Any]], int, int]:
        with Image.open(image_path) as img:
            width, height = img.size

        # The supplied training artifacts show right-facing cephalograms while
        # the bundled demo images are left-facing. Prefer native orientation,
        # then retry a mirrored image and map coordinates back to the original.
        landmarks = self._predict_source(image_path, width, height)
        if landmarks is None:
            temp_path: str | None = None
            try:
                with Image.open(image_path) as img:
                    flipped = img.convert("RGB").transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as temp:
                        temp_path = temp.name
                    flipped.save(temp_path, format="PNG")

                landmarks = self._predict_source(
                    temp_path, width, height, mirrored=True
                )
            finally:
                if temp_path and os.path.exists(temp_path):
                    os.unlink(temp_path)

        if landmarks is None:
            raise NoCephalogramDetectedError(
                "No cephalogram was detected in native or horizontally mirrored orientation."
            )

        return landmarks, width, height


DEFAULT_MODEL_PATH = (
    Path(__file__).resolve().parents[1]
    / "models"
    / "weights"
    / "cephavision_yolo_pose_best.pt"
)
_predictor: BasePredictor | None = None
_predictor_lock = Lock()


def get_predictor() -> BasePredictor:
    """Return the configured trained predictor, loading it once per process.

    ``CEPHAVISION_USE_MOCK=true`` is an explicit escape hatch for UI-only
    development. The normal application path never silently substitutes mock
    coordinates for a missing or broken trained model.
    """
    global _predictor
    if _predictor is not None:
        return _predictor

    with _predictor_lock:
        if _predictor is not None:
            return _predictor

        if os.getenv("CEPHAVISION_USE_MOCK", "false").lower() == "true":
            _predictor = MockPredictor()
            return _predictor

        model_path = os.getenv("CEPHAVISION_MODEL_PATH", str(DEFAULT_MODEL_PATH))
        image_size = int(os.getenv("CEPHAVISION_MODEL_IMGSZ", "1024"))
        confidence = float(os.getenv("CEPHAVISION_MODEL_CONFIDENCE", "0.25"))
        device = os.getenv("CEPHAVISION_MODEL_DEVICE", "cpu")
        _predictor = UltralyticsPosePredictor(
            model_path,
            image_size=image_size,
            confidence_threshold=confidence,
            device=device,
        )
        return _predictor
