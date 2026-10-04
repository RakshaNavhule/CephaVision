"""Transparent quality checks for landmark review; these are not diagnoses."""
from __future__ import annotations

import math
from typing import Any


def validate_landmarks(landmarks: list[dict[str, Any]], width: int, height: int) -> dict[str, Any]:
    diagonal = max(1.0, math.hypot(width, height))
    warnings: list[dict[str, Any]] = []
    low_confidence = []
    outside = []
    points = []
    for point in landmarks:
        point_id = int(point.get("id", 0))
        confidence = float(point.get("confidence", 0))
        x, y = float(point.get("x", -1)), float(point.get("y", -1))
        if confidence < 0.5:
            low_confidence.append(point_id)
        if not (0 <= x < width and 0 <= y < height):
            outside.append(point_id)
        points.append((point_id, x, y))

    if low_confidence:
        warnings.append({"code": "LOW_CONFIDENCE", "severity": "review", "landmark_ids": low_confidence, "message": "One or more landmarks have low model confidence. Review these points on the image."})
    if outside:
        warnings.append({"code": "OUT_OF_BOUNDS", "severity": "error", "landmark_ids": outside, "message": "A landmark is outside the image boundary. Correct it before saving."})

    duplicates: list[list[int]] = []
    for i, (id_a, x_a, y_a) in enumerate(points):
        for id_b, x_b, y_b in points[i + 1:]:
            if math.hypot(x_a - x_b, y_a - y_b) < diagonal * 0.003:
                duplicates.append([id_a, id_b])
    if duplicates:
        involved = sorted({item for pair in duplicates for item in pair})
        warnings.append({"code": "NEAR_OVERLAP", "severity": "review", "landmark_ids": involved, "message": "Some points are nearly overlapping. Confirm that this is anatomically intended."})

    if len(landmarks) < 29:
        warnings.append({"code": "INCOMPLETE_SET", "severity": "error", "landmark_ids": [], "message": f"Expected 29 landmarks; received {len(landmarks)}."})

    return {
        "status": "review required" if warnings else "no geometric flags",
        "warning_count": len(warnings),
        "warnings": warnings,
        "low_confidence_ids": low_confidence,
        "confidence_bands": {
            "high": sum(float(p.get("confidence", 0)) >= 0.8 for p in landmarks),
            "moderate": sum(0.5 <= float(p.get("confidence", 0)) < 0.8 for p in landmarks),
            "low": len(low_confidence),
            "mean": round(sum(float(p.get("confidence", 0)) for p in landmarks) / max(1, len(landmarks)), 3),
        },
    }
