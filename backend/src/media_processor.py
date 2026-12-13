import base64
import io
import os

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_EDGE = int(os.getenv("MAX_IMAGE_EDGE", "2048"))
MAX_PIXELS = 50_000_000

# MIME type -> extension. The transcription API infers the format from the filename.
AUDIO_TYPES = {
    "audio/webm": "webm",
    "video/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "mp4",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
}


class MediaError(ValueError):
    pass


def normalise_image(data: bytes, max_edge: int = MAX_EDGE) -> Image.Image:
    try:
        img = Image.open(io.BytesIO(data), formats=["PNG", "JPEG"])
        if img.width * img.height > MAX_PIXELS:
            raise MediaError("image has too many pixels")
        # Match the orientation the browser displays, or boxes land rotated.
        img = ImageOps.exif_transpose(img)
        if img.mode in ("RGBA", "LA", "P"):
            rgba = img.convert("RGBA")
            img = Image.new("RGB", rgba.size, "white")
            img.paste(rgba, mask=rgba.getchannel("A"))
        else:
            img = img.convert("RGB")
        img.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
        return img
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise MediaError("not a valid PNG or JPEG") from exc


def process_image(data: bytes) -> str:
    out = io.BytesIO()
    normalise_image(data).save(out, format="JPEG", quality=90)
    return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")


def prepare_audio(data: bytes, content_type: str | None) -> tuple[str, bytes, str]:
    """Return a (filename, bytes, mime) payload for the transcription API."""
    mime = (content_type or "").split(";")[0].strip().lower()
    if mime not in AUDIO_TYPES:
        raise MediaError(f"unsupported audio type: {mime or 'unknown'}")
    if not data:
        raise MediaError("audio is empty")
    return f"audio.{AUDIO_TYPES[mime]}", data, mime
