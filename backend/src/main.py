import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.concurrency import run_in_threadpool  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from openai import AsyncOpenAI  # noqa: E402
from sse_starlette.sse import EventSourceResponse  # noqa: E402

from .media_processor import MediaError, prepare_audio, process_image  # noqa: E402
from .multimodal_engine import analyze_stream, to_sse  # noqa: E402

MAX_IMAGE = 15 * 1024 * 1024
MAX_AUDIO = 25 * 1024 * 1024


def mock_mode() -> bool:
    return os.getenv("MOCK_MODE") == "1"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.openai = None
    if not mock_mode():
        if not os.getenv("OPENAI_API_KEY"):
            raise RuntimeError("Set OPENAI_API_KEY, or MOCK_MODE=1 to run without one")
        app.state.openai = AsyncOpenAI()
    yield
    if app.state.openai:
        await app.state.openai.close()


app = FastAPI(title="Multimodal Grounding API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
)


async def read_limited(upload: UploadFile, limit: int) -> bytes:
    data = await upload.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, "file is too large")
    return data


@app.get("/health")
async def health() -> dict[str, object]:
    return {"ok": True, "mock": mock_mode()}


@app.post("/api/analyze")
async def analyze(
    request: Request,
    image: UploadFile = File(...),
    audio: UploadFile | None = File(None),
    query: str = Form("", max_length=2000),
) -> EventSourceResponse:
    try:
        image_url = await run_in_threadpool(process_image, await read_limited(image, MAX_IMAGE))
        clip = None
        if audio is not None:
            clip = prepare_audio(await read_limited(audio, MAX_AUDIO), audio.content_type)
    except MediaError as exc:
        raise HTTPException(415, str(exc)) from exc

    client = getattr(request.app.state, "openai", None)

    async def events() -> AsyncIterator[dict[str, str]]:
        async for ev in analyze_stream(client, image_url, query, clip):
            yield to_sse(ev)

    return EventSourceResponse(events())
