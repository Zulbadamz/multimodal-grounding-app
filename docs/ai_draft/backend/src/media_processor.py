import base64
import io

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_SIDE = 2048
MAX_PIXELS = 50_000_000


class InvalidImageError(ValueError):
    pass


def process_image(data: bytes) -> str:
    """Return a JPEG data URL: upright, RGB, at most 2048x2048."""
    try:
        img = Image.open(io.BytesIO(data), formats=["PNG", "JPEG"])
        if img.width * img.height > MAX_PIXELS:
            raise InvalidImageError("image has too many pixels")
        # Apply EXIF orientation so model coordinates match what the browser shows.
        img = ImageOps.exif_transpose(img)
        if img.mode in ("RGBA", "LA", "P"):
            rgba = img.convert("RGBA")
            img = Image.new("RGB", rgba.size, "white")
            img.paste(rgba, mask=rgba.getchannel("A"))
        else:
            img = img.convert("RGB")
        img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=90)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise InvalidImageError("not a valid PNG or JPEG") from exc
    return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")
