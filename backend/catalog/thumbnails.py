import io
import os

from django.core.files.base import ContentFile
from PIL import Image, ImageOps


def _prepare_clean_pil_image(img):
    img_format = (img.format or "PNG").upper()
    if img_format not in {"JPEG", "PNG", "WEBP"}:
        img_format = "PNG"

    transposed = ImageOps.exif_transpose(img)
    if img_format == "JPEG" and transposed.mode in {"RGBA", "LA", "P"}:
        transposed = transposed.convert("RGB")

    cleaned = transposed.copy()
    cleaned.info.pop("exif", None)
    return cleaned, img_format


def sanitize_product_image(uploaded_file):
    uploaded_file.seek(0)
    with Image.open(uploaded_file) as img:
        cleaned, img_format = _prepare_clean_pil_image(img)
        buffer = io.BytesIO()
        save_kwargs = {"format": img_format}
        if img_format == "JPEG":
            save_kwargs["quality"] = 90
            save_kwargs["optimize"] = True
        cleaned.save(buffer, **save_kwargs)
        buffer.seek(0)

    ext_map = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
    ext = ext_map[img_format]
    base_name = os.path.splitext(
        os.path.basename(getattr(uploaded_file, "name", "") or "image")
    )[0]
    uploaded_file.seek(0)
    return ContentFile(buffer.getvalue(), name=f"{base_name}.{ext}")


def generate_product_thumbnail(uploaded_file, max_size=(300, 300)):
    uploaded_file.seek(0)
    with Image.open(uploaded_file) as img:
        cleaned, img_format = _prepare_clean_pil_image(img)
        thumb = cleaned.copy()
        thumb.thumbnail(max_size)

        buffer = io.BytesIO()
        thumb.save(buffer, format=img_format)
        buffer.seek(0)

    ext_map = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
    ext = ext_map[img_format]
    uploaded_file.seek(0)
    return ContentFile(buffer.getvalue(), name=f"thumb.{ext}")