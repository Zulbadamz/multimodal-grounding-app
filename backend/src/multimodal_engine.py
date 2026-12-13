import asyncio
import html
import json
import logging
import os
import re
import time
from collections.abc import AsyncIterator

from openai import AsyncOpenAI
from pydantic import ValidationError

from .schemas import GroundedBox, StreamEvent

log = logging.getLogger(__name__)

SYSTEM_PROMPT = (
    "You are a visual inspection assistant. Detect objects matching the query. Write short "
    "markdown explanations, and for each key entity emit one tag on its own line, outside "
    "code blocks: <box label='...' ymin='...' xmin='...' ymax='...' xmax='...' "
    "severity='LOW|MED|HIGH' />. Coordinates are integers normalized from 0 to 1000 relative "
    "to the full image. Do not use apostrophes inside labels."
)
TAG = re.compile(r"""<box\b(?:[^<>'"]|'[^']*'|"[^"]*")*/>""")
ATTR = re.compile(r"""(\w+)\s*=\s*(?:'([^']*)'|"([^"]*)")""")
MAX_TAG = 600

Item = str | GroundedBox


class BoxStreamParser:
    """Split a token stream into display text and boxes, across any chunk boundary."""

    def __init__(self) -> None:
        self.buf = ""

    def feed(self, delta: str) -> list[Item]:
        self.buf += delta
        out: list[Item] = []
        while self.buf:
            start = self.buf.find("<")
            if start == -1:
                out.append(self.buf)
                self.buf = ""
                break
            if start:
                out.append(self.buf[:start])
                self.buf = self.buf[start:]
            match = TAG.match(self.buf)
            if match:
                box = self._parse(match.group())
                if box:
                    out.append(box)
                self.buf = self.buf[match.end():]
                continue
            # Hold back anything that could still become a box tag.
            could_be_tag = "<box".startswith(self.buf[:4]) and (
                len(self.buf) <= 4 or self.buf[4].isspace()
            )
            if could_be_tag and len(self.buf) < MAX_TAG:
                break
            out.append("<")
            self.buf = self.buf[1:]
        return out

    def flush(self) -> list[Item]:
        rest, self.buf = self.buf, ""
        return [] if rest.startswith("<box") or not rest else [rest]

    @staticmethod
    def _parse(tag: str) -> GroundedBox | None:
        a = {k: html.unescape(x or y) for k, x, y in ATTR.findall(tag)}
        try:
            return GroundedBox(
                label=a["label"],
                box_2d=(a["ymin"], a["xmin"], a["ymax"], a["xmax"]),
                severity=a.get("severity", "MED"),
            )
        except (KeyError, ValidationError):
            log.warning("dropped invalid box tag: %s", tag)
            return None


async def transcribe(client: AsyncOpenAI, payload: tuple[str, bytes, str]) -> str:
    result = await client.audio.transcriptions.create(
        model=os.getenv("TRANSCRIBE_MODEL", "whisper-1"), file=payload
    )
    return result.text.strip()


async def model_deltas(client: AsyncOpenAI, image_url: str, query: str) -> AsyncIterator[str]:
    stream = await client.chat.completions.create(
        model=os.getenv("VLM_MODEL", "gpt-4o"),
        stream=True,
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": [
                {"type": "text", "text": query},
                {"type": "image_url", "image_url": {"url": image_url, "detail": "high"}},
            ]},
        ],
    )
    async with stream:
        async for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content


MOCK_REPLY = (
    "## Mock analysis\nThis is a **canned response** for testing without an API key. "
    "Boxes are fixed and do not describe your image.\n"
    "<box label='Mock region A' ymin='100' xmin='200' ymax='500' xmax='600' severity='HIGH' />\n"
    "- A second region follows.\n"
    "<box label='Mock region B' ymin='550' xmin='550' ymax='900' xmax='950' severity='LOW' />\n"
)


async def mock_deltas() -> AsyncIterator[str]:
    for i in range(0, len(MOCK_REPLY), 7):
        await asyncio.sleep(0.04)
        yield MOCK_REPLY[i:i + 7]


async def analyze_stream(
    client: AsyncOpenAI | None,
    image_url: str,
    query: str,
    audio: tuple[str, bytes, str] | None,
) -> AsyncIterator[StreamEvent]:
    """client=None means mock mode."""
    start = time.perf_counter()

    def ms(since: float) -> int:
        return round((time.perf_counter() - since) * 1000)

    try:
        prompt = query.strip()
        if audio:
            t0 = time.perf_counter()
            spoken = await transcribe(client, audio) if client else "Mock transcription of your recording"
            yield StreamEvent(event="transcription", data={"text": spoken})
            yield StreamEvent(event="metrics", data={"transcription_ms": ms(t0)})
            prompt = "\n".join(p for p in (prompt, spoken) if p)
        prompt = prompt or "Identify the key objects and any visible problems."

        deltas = model_deltas(client, image_url, prompt) if client else mock_deltas()
        parser = BoxStreamParser()
        first = True

        def events(items: list[Item]) -> list[StreamEvent]:
            return [
                StreamEvent(event="text", data={"delta": i}) if isinstance(i, str)
                else StreamEvent(event="box", data=i.model_dump(mode="json"))
                for i in items
            ]

        async for delta in deltas:
            if first:
                first = False
                yield StreamEvent(event="metrics", data={"ttft_ms": ms(start)})
            for ev in events(parser.feed(delta)):
                yield ev
        for ev in events(parser.flush()):
            yield ev
        yield StreamEvent(event="metrics", data={"total_ms": ms(start)})
        yield StreamEvent(event="done", data={})
    except Exception:
        log.exception("analysis failed")
        yield StreamEvent(event="error", data={"message": "Model request failed. Check the backend log."})


def to_sse(ev: StreamEvent) -> dict[str, str]:
    return {"event": ev.event, "data": json.dumps(ev.data)}
