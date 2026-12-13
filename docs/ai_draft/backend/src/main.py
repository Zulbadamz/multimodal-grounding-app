import json
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import PurePath

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from openai import AsyncOpenAI, OpenAIError
from sse_starlette.sse import EventSourceResponse

from .media_processor import InvalidImageError, process_image
from .multimodal_engine import stream_grounding, transcribe

log = logging.getLogger(__name__)
MAX_IMAGE = 15 * 1024 * 1024
MAX_AUDIO = 25 * 1024 * 1024
AUDIO_EXT = {".wav", ".mp3", ".webm", ".mp4"}  # .mp4: Safari recordings


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with AsyncOpenAI() as client:
        app.state.openai = client
        yield


app = FastAPI(title="Visual Grounding API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["POST"],
)


async def read_limited(upload: UploadFile, limit: int) -> bytes:
    data = await upload.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"{upload.filename} is too large")
    return data


@app.post("/api/analyze")
async def analyze(
    request: Request,
    image: UploadFile = File(...),
    audio: UploadFile | None = File(None),
    query: str = Form("", max_length=2000),
) -> EventSourceResponse:
    client: AsyncOpenAI = request.app.state.openai
    try:
        image_url = await run_in_threadpool(process_image, await read_limited(image, MAX_IMAGE))
    except InvalidImageError as exc:
        raise HTTPException(415, str(exc)) from exc

    # Uploads must be read before the streaming response starts.
    clip: tuple[str, bytes] | None = None
    if audio is not None:
        name = PurePath(audio.filename or "").name
        if PurePath(name).suffix.lower() not in AUDIO_EXT:
            raise HTTPException(415, "audio must be WAV, MP3 or WEBM")
        clip = (name, await read_limited(audio, MAX_AUDIO))

    async def events() -> AsyncIterator[dict[str, str]]:
        # Payloads are JSON so newlines and leading spaces in deltas survive SSE framing.
        try:
            prompt = query.strip()
            if clip:
                spoken = await transcribe(client, *clip)
                prompt = "\n".join(p for p in (prompt, spoken) if p)
            prompt = prompt or "Identify the key objects and any visible problems."
            async for kind, value in stream_grounding(client, image_url, prompt):
                data = json.dumps({"delta": value}) if isinstance(value, str) else value.model_dump_json()
                yield {"event": kind, "data": data}
            yield {"event": "done", "data": "{}"}
        except OpenAIError:
            log.exception("OpenAI request failed")
            yield {"event": "error", "data": json.dumps({"message": "model request failed"})}

    return EventSourceResponse(events())
