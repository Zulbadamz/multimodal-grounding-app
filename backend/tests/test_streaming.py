import io
import json

import httpx
import pytest
from PIL import Image
from pydantic import ValidationError

from src.main import app
from src.multimodal_engine import BoxStreamParser
from src.schemas import GroundedBox

TAG = "<box label='crack' ymin='100' xmin='45' ymax='380' xmax='410' severity='HIGH' />"


async def test_sse_endpoint(monkeypatch):
    monkeypatch.setenv("MOCK_MODE", "1")
    png = io.BytesIO()
    Image.new("RGB", (64, 64)).save(png, "PNG")
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        r = await c.post("/api/analyze", files={
            "image": ("a.png", png.getvalue(), "image/png"),
            "audio": ("a.webm", b"fake", "audio/webm;codecs=opus"),
        })
    assert r.headers["content-type"].startswith("text/event-stream")
    lines = r.text.splitlines()
    for name in ("transcription", "text", "box", "metrics", "done"):
        assert f"event: {name}" in lines
    boxes = [json.loads(lines[i + 1][6:]) for i, l in enumerate(lines) if l == "event: box"]
    assert len(boxes) == 2 and boxes[0]["box_2d"] == [100, 200, 500, 600]


@pytest.mark.parametrize("cut", range(1, len(TAG)))
def test_tag_split_at_every_boundary(cut):
    p = BoxStreamParser()
    text = f"before {TAG} after"
    i = len("before ") + cut
    items = p.feed(text[:i]) + p.feed(text[i:]) + p.flush()
    assert "".join(x for x in items if isinstance(x, str)) == "before  after"
    assert [x.label for x in items if not isinstance(x, str)] == ["crack"]


def test_ordinary_angle_brackets_pass_through():
    p = BoxStreamParser()
    items = p.feed("a < b <boxer> c <") + p.flush()
    assert "".join(items) == "a < b <boxer> c <"


def test_coordinates_clamped_and_ordered():
    b = GroundedBox(label="x", box_2d=(-5, 0, 900, 1004), severity="Medium")
    assert b.box_2d == (0, 0, 900, 1000) and b.severity == "MED"
    for bad in [(500, 0, 100, 10), (0, 10, 10, 10), (1001, 0, 1002, 5)]:
        with pytest.raises(ValidationError):
            GroundedBox(label="x", box_2d=bad)
