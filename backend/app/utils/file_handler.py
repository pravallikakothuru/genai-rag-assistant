"""File handling utilities for secure document uploads."""
import os
import uuid
import hashlib
import mimetypes
from pathlib import Path
from typing import Optional, Tuple
import aiofiles
import structlog
from fastapi import UploadFile, HTTPException, status

from app.core.config import settings

logger = structlog.get_logger()

ALLOWED_MIME_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain",
    "md": "text/markdown",
}

MAX_FILE_SIZE = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024  # Convert to bytes


def get_file_extension(filename: str) -> str:
    """Extract and validate file extension."""
    ext = Path(filename).suffix.lower().lstrip(".")
    return ext


def validate_file_type(filename: str, content_type: str) -> str:
    """Validate file type is allowed."""
    ext = get_file_extension(filename)

    if ext not in settings.ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File type '{ext}' not allowed. Allowed: {', '.join(settings.ALLOWED_EXTENSIONS)}",
        )

    # Validate MIME type matches extension
    expected_mime = ALLOWED_MIME_TYPES.get(ext)
    if expected_mime and content_type and content_type not in [expected_mime, "application/octet-stream"]:
        logger.warning(
            "MIME type mismatch",
            filename=filename,
            expected=expected_mime,
            received=content_type,
        )

    return ext


def sanitize_filename(filename: str) -> str:
    """Sanitize filename to prevent path traversal."""
    # Remove path components
    filename = Path(filename).name
    # Replace dangerous characters
    safe_chars = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._- ")
    filename = "".join(c if c in safe_chars else "_" for c in filename)
    # Limit length
    name, ext = os.path.splitext(filename)
    return f"{name[:200]}{ext}"


def generate_unique_filename(original_filename: str) -> str:
    """Generate a unique filename using UUID."""
    ext = Path(original_filename).suffix.lower()
    unique_id = str(uuid.uuid4())
    return f"{unique_id}{ext}"


async def save_upload_file(upload_file: UploadFile, owner_id: int) -> Tuple[str, int, str]:
    """
    Save uploaded file to disk securely.
    Returns: (file_path, file_size, mime_type)
    """
    # Create upload directory
    upload_dir = Path(settings.UPLOAD_DIR) / str(owner_id)
    upload_dir.mkdir(parents=True, exist_ok=True)

    # Validate and sanitize
    original_name = sanitize_filename(upload_file.filename or "upload.txt")
    file_type = validate_file_type(original_name, upload_file.content_type or "")
    unique_name = generate_unique_filename(original_name)
    file_path = upload_dir / unique_name

    # Read and validate file size
    content = await upload_file.read()
    file_size = len(content)

    if file_size > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File too large. Max size: {settings.MAX_UPLOAD_SIZE_MB}MB",
        )

    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Empty file not allowed",
        )

    # Validate file content (magic bytes)
    validate_file_content(content, file_type)

    # Save to disk
    async with aiofiles.open(file_path, "wb") as f:
        await f.write(content)

    mime_type = upload_file.content_type or ALLOWED_MIME_TYPES.get(file_type, "application/octet-stream")

    logger.info(
        "File saved",
        filename=unique_name,
        original=original_name,
        size=file_size,
        type=file_type,
    )

    return str(file_path), file_size, mime_type


def validate_file_content(content: bytes, file_type: str) -> None:
    """Validate file content using magic bytes."""
    magic_bytes = {
        "pdf": b"%PDF",
        "docx": b"PK\x03\x04",  # ZIP-based format
        "txt": None,  # No magic bytes for text
        "md": None,
    }

    expected_magic = magic_bytes.get(file_type)
    if expected_magic and not content.startswith(expected_magic):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {file_type.upper()} file content",
        )


async def delete_file(file_path: str) -> bool:
    """Delete a file from disk."""
    try:
        path = Path(file_path)
        if path.exists():
            path.unlink()
            logger.info("File deleted", path=file_path)
            return True
        return False
    except Exception as e:
        logger.error("File deletion failed", path=file_path, error=str(e))
        return False


def compute_file_hash(file_path: str) -> str:
    """Compute SHA256 hash of a file."""
    sha256 = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            sha256.update(chunk)
    return sha256.hexdigest()
