"""Pixel-coordinate cephalometric geometry for research review.

Measurements are explicitly marked as estimates because this project has no
image calibration or clinical validation protocol. Angles are computed from
the current landmark coordinates, so edits immediately change the result.
"""
from __future__ import annotations

import math
from typing import Any


def _point(index: int, landmarks: list[dict[str, Any]]) -> tuple[float, float] | None:
    item = next((entry for entry in landmarks if int(entry.get("id", -1)) == index), None)
    if item is None:
        return None
    return float(item["x"]), float(item["y"])


def _angle(a: tuple[float, float], vertex: tuple[float, float], c: tuple[float, float]) -> float | None:
    va = (a[0] - vertex[0], a[1] - vertex[1])
    vc = (c[0] - vertex[0], c[1] - vertex[1])
    denominator = math.hypot(*va) * math.hypot(*vc)
    if denominator < 1e-8:
        return None
    cosine = max(-1.0, min(1.0, (va[0] * vc[0] + va[1] * vc[1]) / denominator))
    return round(math.degrees(math.acos(cosine)), 1)


def _line_angle(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float], d: tuple[float, float]) -> float | None:
    first = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
    second = math.degrees(math.atan2(d[1] - c[1], d[0] - c[0]))
    value = abs((first - second + 180) % 360 - 180)
    return round(min(value, 180 - value), 1)


def calculate_measurements(landmarks: list[dict[str, Any]], validated: bool = False) -> dict[str, Any]:
    """Return reproducible angular estimates; no physical scale is assumed."""
    by_id = {int(point["id"]): point for point in landmarks if "id" in point}
    s, n, a, b = (_point(i, landmarks) for i in (11, 5, 1, 3))
    po, orbitale, go, me = (_point(i, landmarks) for i in (16, 6, 15, 4))
    sna = _angle(s, n, a) if s and n and a else None
    snb = _angle(s, n, b) if s and n and b else None
    anb = round(sna - snb, 1) if sna is not None and snb is not None else None
    fma = _line_angle(po, orbitale, go, me) if po and orbitale and go and me else None
    return {
        "status": "Research estimate from detected landmark coordinates; clinician review required.",
        "validated": False,
        "coordinate_basis": "source-image pixels; no physical calibration applied",
        "metrics": {"SNA": sna, "SNB": snb, "ANB": anb, "FMA": fma},
        "available": [name for name, value in {"SNA": sna, "SNB": snb, "ANB": anb, "FMA": fma}.items() if value is not None],
        "landmark_confidence": {
            str(point_id): round(float(by_id[point_id].get("confidence", 0)), 3)
            for point_id in (11, 5, 1, 3, 16, 6, 15, 4) if point_id in by_id
        },
    }
