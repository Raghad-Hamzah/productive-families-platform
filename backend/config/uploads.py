
import os
import uuid

from django.utils.deconstruct import deconstructible
from PIL import Image, UnidentifiedImageError
from rest_framework import serializers

MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}


@deconstructible
class RandomUploadPath:
    def __init__(self, subdir):
        self.subdir = subdir

    def __call__(self, instance, filename):
        _, ext = os.path.splitext(filename or "")
        safe_ext = ext.lower() if ext else ""
        return f"{self.subdir}/{uuid.uuid4().hex}{safe_ext}"


def validate_image_file(uploaded_file):
    if uploaded_file.size > MAX_UPLOAD_SIZE_BYTES:
        raise serializers.ValidationError(
            "حجم الصورة يجب ألا يتجاوز 5 ميجابايت."
        )

    try:
        uploaded_file.seek(0)
        with Image.open(uploaded_file) as img:
            img_format = (img.format or "").upper()
            img.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise serializers.ValidationError(
            "الملف المرفق ليس صورة صالحة."
        ) from exc
    finally:
        uploaded_file.seek(0)

    if img_format not in ALLOWED_IMAGE_FORMATS:
        raise serializers.ValidationError(
            "صيغة الصورة غير مدعومة. الصيغ المسموحة: JPG, PNG, WebP."
        )

    return uploaded_file


def validate_verification_document_file(uploaded_file):
    if uploaded_file.size > MAX_UPLOAD_SIZE_BYTES:
        raise serializers.ValidationError(
            "حجم الوثيقة يجب ألا يتجاوز 5 ميجابايت."
        )

    uploaded_file.seek(0)
    header = uploaded_file.read(5)
    uploaded_file.seek(0)

    if header == b"%PDF-":
        return uploaded_file

    try:
        return validate_image_file(uploaded_file)
    except serializers.ValidationError as exc:
        raise serializers.ValidationError(
            "صيغة الوثيقة غير مدعومة. يُسمح فقط بملف PDF أو صورة JPG/PNG/WebP صالحة."
        ) from exc