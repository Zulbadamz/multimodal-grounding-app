# Multimodal Grounding App

Upload a photo or screenshot, ask by voice or text, and watch analysis text and bounding boxes stream in.
FastAPI backend, Next.js frontend.

## Architecture
```mermaid
sequenceDiagram
    actor U as User
    participant C as Next.js client
    participant A as FastAPI /api/analyze
    participant W as Whisper ASR
    participant V as VLM grounding engine
    participant G as GroundingCanvas
    U->>C: Image + audio or text
    C->>A: multipart POST
    A->>A: EXIF fix, downsample, base64
    A->>W: audio (if present)
    W-->>A: transcript
    A-->>C: SSE transcription, metrics
    A->>V: image + intent (stream)
    loop tokens
        V-->>A: delta
        A-->>C: SSE text / box
        C->>G: draw box
    end
    A-->>C: SSE metrics, done
```

## Run with Docker
```bash
export OPENAI_API_KEY=sk-...      # or: export MOCK_MODE=1
docker compose up --build
```
Open http://localhost:3000.

## Run locally
Backend (Python 3.11, [uv](https://docs.astral.sh/uv/)):
```bash
cd backend
cp .env.example .env              # add your key, or set MOCK_MODE=1
uv sync
uv run uvicorn src.main:app --port 8000
```
Frontend (Node 22, pnpm):
```bash
cd frontend
pnpm install
pnpm dev
```

## Tests
```bash
cd backend && uv run pytest -v
cd frontend && pnpm exec playwright install chromium && pnpm test
```

## Environment variables
| Variable | Default | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | none | Required unless mock mode |
| `MOCK_MODE` | `0` | `1` returns canned boxes and transcript |
| `PORT` | `8000` | Documented host port; pass `--port` to uvicorn to change it |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowed origins |
| `VLM_MODEL` | `gpt-4o` | Vision model |
| `TRANSCRIBE_MODEL` | `whisper-1` | Transcription model |
| `MAX_IMAGE_EDGE` | `2048` | Longest edge sent to the model; `1568` saves memory |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Backend URL, fixed at frontend build time |

## Visual grounding specification
1. The model writes `<box .../>` tags with integers from 0 to 1000, relative to the whole image.
2. `BoxStreamParser` buffers from any `<` that could start a tag until it closes, so chunk splits are safe.
3. Boxes are clamped to the range, checked for `ymin < ymax` and `xmin < xmax`, and sent as
   `{"type":"box","label":...,"box_2d":[ymin,xmin,ymax,xmax],"severity":...}`.
4. The client computes the painted image rectangle: `scale = min(clientW/naturalW, clientH/naturalH)`,
   with offsets of half the leftover space. Then `x = offsetX + xmin/1000 * paintedW`, likewise for y.
5. A `ResizeObserver` recomputes this on every size change.

## AI audit summary
The draft leaked box markup into the text stream, dropped near-valid boxes, mislabelled non-WebM audio and
relied on CSS percentages. Details and diffs are in [ai_prompt_log.md](ai_prompt_log.md).

## Limits
No authentication or rate limiting, so do not expose it publicly with a real key. Model coordinates are approximate.
