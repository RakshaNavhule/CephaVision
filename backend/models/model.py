"""Model integration notes.

The supplied trained checkpoint is an Ultralytics YOLO11n-Pose model, not the
old ResNet regression sketch that previously lived in this file. Runtime model
loading is implemented in ``backend.services.predictor.UltralyticsPosePredictor``
so the API can validate the checkpoint schema and normalize its output into the
frontend's landmark contract.
"""
