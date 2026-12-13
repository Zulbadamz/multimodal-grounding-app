import html
import re
from collections.abc import AsyncIterator

from openai import AsyncOpenAI
from pydantic import ValidationError

from .schemas import BoundingBox

SYSTEM_PROMPT = (
    "Detect objects matching the query. Output markdown text explanations, and for each "
    "key entity, emit a strict JSON tag: <box label='...' ymin='...' xmin='...' "
    "ymax='...' xmax='...' severity='LOW|MED|HIGH' /> with coordinates normalized "
    "from 0 to 1000. Emit each tag on its own line, never inside a code block."
)

# Quoted values are matched as units, so '>' or '/' inside a label does not end the tag.
TAG = re.compile(r"""<box\b(?:[^<>'"]|'[^']*'|"[^"]*")*/>""")
ATTR = re.compile(r"""(\w+)\s*=\s*(?:'([^']*)'|"([^"]*)")""")
MAX_TAG = 600


class BoxParser:
    """Incrementally extract completed <box/> tags from a token stream."""

    def __init__(self) -> None:
        self.buf = ""

    def feed(self, delta: str) -> list[BoundingBox]:
        self.buf += delta
        boxes: list[BoundingBox] = []
        end = 0
        for match in TAG.finditer(self.buf):
            end = match.end()
            attrs = {k: html.unescape(a or b) for k, a, b in ATTR.findall(match.group())}
            try:
                boxes.append(BoundingBox.model_validate(attrs))
            except ValidationError:
                pass  # malformed boxes are dropped; the raw text is still streamed
        self.buf = self.buf[end:]
        start = self.buf.rfind("<box")
        # Keep an unfinished tag, or just enough to catch a split "<box".
        self.buf = self.buf[start:][:MAX_TAG] if start >= 0 else self.buf[-3:]
        if len(self.buf) == MAX_TAG:
            self.buf = ""
        return boxes


async def transcribe(client: AsyncOpenAI, filename: str, data: bytes) -> str:
    result = await client.audio.transcriptions.create(model="whisper-1", file=(filename, data))
    return result.text.strip()


async def stream_grounding(
    client: AsyncOpenAI, image_url: str, query: str
) -> AsyncIterator[tuple[str, str | BoundingBox]]:
    stream = await client.chat.completions.create(
        model="gpt-4o",
        stream=True,
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": [
                {"type": "text", "text": query},
                {"type": "image_url", "image_url": {"url": image_url, "detail": "high"}},
            ]},
        ],
    )
    parser = BoxParser()
    async with stream:
        async for chunk in stream:
            delta = chunk.choices[0].delta.content if chunk.choices else None
            if not delta:
                continue
            yield "text", delta
            for box in parser.feed(delta):
                yield "box", box
