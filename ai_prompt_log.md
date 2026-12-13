# AI prompt log

## Tooling
Claude (Anthropic) generated the draft in a separate agent run, then audited and rewrote it in a second pass.
The unedited draft is in `docs/ai_draft/`.

## Initial prompt
The assignment's sample prompt, condensed, with GPT-4o as the model. The agent was also told to write
a compact first pass without installing or testing anything.

> You are a Principal Full-Stack AI Systems Architect specializing in multimodal vision-language interfaces.
> Build a production-grade multimodal system in Python 3.11 (FastAPI) and Next.js (React 19/App Router)
> featuring visual grounding and real-time SSE streaming. Ingest multipart image plus optional audio
> (WAV/MP3/WEBM) or text; transcribe with Whisper; resize images over 2048px, convert to RGB, base64;
> call GPT-4o requesting `<box label ymin xmin ymax xmax severity />` tags on a 0-1000 scale; stream
> `text` and `box` events with sse-starlette; build MediaUploader (drag-drop, MediaRecorder),
> GroundingCanvas (responsive overlay) and StreamingConsole (auto-scroll).

## What the draft already got right
It buffered tags across chunks, applied EXIF orientation, named WebM uploads correctly and ran Pillow
off the event loop. The flaws below are the ones actually present.

## Flaw 1: streaming buffer leaked raw tags into the text
Every delta was forwarded before parsing, so users saw `<box .../>` markup in the console.
```diff
- yield "text", delta
- for box in parser.feed(delta):
-     yield "box", box
+ for ev in events(parser.feed(delta)):   # parser returns text and boxes, holding back partial tags
+     yield ev
```
Verified by `test_tag_split_at_every_boundary`.

## Flaw 2: slightly invalid boxes were silently dropped
Run against the draft parser, `severity="MEDIUM"` and `xmax="1004"` each returned `[]`.
```diff
- ymin: float = Field(ge=0, le=1000)   # out of range: whole box rejected
- severity: Literal["LOW", "MED", "HIGH"]
+ y0, x0, y1, x1 = (min(1000.0, max(0.0, n)) for n in v)   # clamp, then check order
+ return {"MEDIUM": "MED", ...}   # normalise synonyms
```

## Flaw 3: non-WebM audio was mislabelled (found by reading the code)
Any recording that was not WebM, such as Ogg, was named `.mp4`. The backend also had no `.ogg` support.
```diff
- const ext = rec.mimeType.includes("webm") ? "webm" : "mp4";
+ const EXT = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4" };
```
The backend now derives the filename from the MIME type (`prepare_audio`).

## Flaw 4: overlay assumed the element box equals the painted image
CSS percentages worked only while the image had no letterboxing. Adding a fixed height with
`object-fit: contain` would shift every box. This was a latent risk, not a visible bug in the draft.
```diff
- left: `${b.xmin / 10}%`, top: `${b.ymin / 10}%`
+ const rect = containRect(naturalWidth, naturalHeight, clientWidth, clientHeight);
+ const [top, left, bottom, right] = projectBox(b.box_2d, rect);   // re-run by ResizeObserver
```

## Missing features added
Transcription and latency events, markdown rendering, hover inspection, visibility toggle, waveform and
timer, catch-all stream error event, clear startup error without an API key, mock mode, tests, Docker.
