import io

from django.core.files.base import ContentFile
from PIL import Image, ImageOps


def generate_product_thumbnail(uploaded_file, max_size=(300, 300)):
    uploaded_file.seek(0)
    with Image.open(uploaded_file) as img:
        img_format = (img.format or "PNG").upper()
        if img_format not in {"JPEG", "PNG", "WEBP"}:
            img_format = "PNG"

        transposed = ImageOps.exif_transpose(img)
        if img_format == "JPEG" and transposed.mode in {"RGBA", "LA", "P"}:
            transposed = transposed.convert("RGB")

        thumb = transposed.copy()
        thumb.thumbnail(max_size)

        buffer = io.BytesIO()
        thumb.save(buffer, format=img_format)
        buffer.seek(0)

    ext_map = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
    ext = ext_map[img_format]
    uploaded_file.seek(0)
    return ContentFile(buffer.getvalue(), name=f"thumb.{ext}")