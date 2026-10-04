import os
from PIL import Image, UnidentifiedImageError

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

def validate_and_preprocess(file_path: str):
    """
    Validates image file extension and opens image to retrieve dimensions & metadata.
    """
    ext = os.path.splitext(file_path)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError("Unsupported image format. Please upload JPG, JPEG, PNG, or WEBP.")

    try:
        with Image.open(file_path) as img:
            img.verify()
        with Image.open(file_path) as img:
            width, height = img.size
            format_name = img.format
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("The uploaded file is not a readable image.") from exc

    if width < 64 or height < 64:
        raise ValueError("The image is too small for landmark detection. Use an image at least 64 × 64 pixels.")

    file_size_bytes = os.path.getsize(file_path)

    return {
        "width": width,
        "height": height,
        "format": format_name,
        "size_bytes": file_size_bytes
    }
