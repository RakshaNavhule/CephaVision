"""Private image storage: local disk for development and Cloudflare R2 in deployment."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path


def _client():
    bucket = os.getenv("R2_BUCKET", "").strip()
    if not bucket:
        return None, None
    import boto3
    endpoint = os.getenv("R2_ENDPOINT_URL", "").strip()
    if not endpoint or not os.getenv("R2_ACCESS_KEY_ID") or not os.getenv("R2_SECRET_ACCESS_KEY"):
        raise RuntimeError("R2_ENDPOINT_URL and R2 credentials are required when R2_BUCKET is set.")
    return boto3.client("s3", endpoint_url=endpoint,
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"], region_name="auto"), bucket


def is_remote() -> bool:
    return bool(os.getenv("R2_BUCKET", "").strip())


def save_upload(owner_id: str, filename: str, contents: bytes, content_type: str, local_dir: Path) -> Path | None:
    client, bucket = _client()
    if client:
        client.put_object(Bucket=bucket, Key=f"{owner_id}/{filename}", Body=contents, ContentType=content_type)
        return None
    folder = local_dir / owner_id
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / filename
    path.write_bytes(contents)
    return path


def download_to_temp(owner_id: str, filename: str, local_dir: Path) -> Path:
    client, bucket = _client()
    if client:
        suffix = Path(filename).suffix
        handle = tempfile.NamedTemporaryFile(prefix="cephavision-", suffix=suffix, delete=False)
        path = Path(handle.name)
        handle.close()
        try:
            client.download_file(bucket, f"{owner_id}/{filename}", str(path))
        except Exception:
            path.unlink(missing_ok=True)
            raise FileNotFoundError(filename)
        return path
    path = local_dir / owner_id / filename
    if not path.is_file():
        raise FileNotFoundError(filename)
    return path


def delete_upload(owner_id: str, filename: str, local_dir: Path) -> None:
    client, bucket = _client()
    if client:
        client.delete_object(Bucket=bucket, Key=f"{owner_id}/{filename}")
    else:
        (local_dir / owner_id / filename).unlink(missing_ok=True)


def signed_download_url(owner_id: str, filename: str, local_dir: Path) -> str | None:
    client, bucket = _client()
    if not client:
        return None
    return client.generate_presigned_url("get_object", Params={"Bucket": bucket, "Key": f"{owner_id}/{filename}"}, ExpiresIn=300)
