# Aariz Dataset Directory Structure

This folder hosts the **Aariz Benchmark Dataset** for training and validating landmark detection models.

## Expected Directory Hierarchy

```text
data/
├── train/
│   ├── images/
│   │   ├── LCR_0001.png
│   │   └── ...
│   └── annotations/
│       ├── LCR_0001.json (29 landmark coordinates x, y)
│       └── ...
├── validation/
│   ├── images/
│   └── annotations/
├── test/
│   ├── images/
│   └── annotations/
└── README.md
```

## PyTorch Loader Usage

Import the loader interface in your training script:

```python
from backend.datasets.aariz_dataset import AarizDataset

train_dataset = AarizDataset(dataset_folder_path="data", mode="TRAIN")
print(f"Loaded {len(train_dataset)} training radiographs.")
```
