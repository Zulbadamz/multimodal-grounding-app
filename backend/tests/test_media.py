import io

import pytest
from PIL import Image

from src.media_processor import MediaError, normalise_image, prepare_audio


def jpeg(size, orientation=None) -> bytes:
    img, out, exif = Image.new("RGB", size, "red"), io.BytesIO(), Image.Exif()
    if orientation:
        exif[0x0112] = orientation
    img.save(out, "JPEG", exif=exif)
    return out.getvalue()


def test_downsamples_to_2048_in_rgb():
    img = normalise_image(jpeg((4000, 3000)), max_edge=2048)
    assert img.size == (2048, 1536) and img.mode == "RGB"


def test_applies_exif_orientation():
    # Orientation 6: stored landscape, displayed portrait.
    assert normalise_image(jpeg((4000, 3000), 6), max_edge=2048).size == (1536, 2048)


def test_rejects_non_image():
    with pytest.raises(MediaError):
        normalise_image(b"not an image")


@pytest.mark.parametrize("mime,name", [
    ("audio/webm;codecs=opus", "audio.webm"),
    ("audio/ogg;codecs=opus", "audio.ogg"),
    ("audio/mp4", "audio.mp4"),
])
def test_audio_payload_matches_format(mime, name):
    filename, data, _ = prepare_audio(b"\x1aE\xdf\xa3fake", mime)
    assert filename == name and data.startswith(b"\x1aE\xdf\xa3")


def test_rejects_unknown_audio():
    with pytest.raises(MediaError):
        prepare_audio(b"x", "text/plain")
