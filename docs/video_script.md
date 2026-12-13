# Video outline (target 6:00, allowed 5:00 to 7:00). Webcam on throughout.

Before recording: run with your real key (MOCK_MODE=0), pick a photo, test the mic, open the files below.

| Time | Show | Say |
|---|---|---|
| 0:00-1:00 | README diagram, folder tree | "Next.js client, FastAPI server. The client POSTs the image and audio. The server streams server-sent events: transcription, text, box, metrics, done." |
| 1:00-2:30 | ai_prompt_log.md, docs/ai_draft | "The draft handled chunk splits and EXIF, but leaked box tags into the text and dropped boxes marked MEDIUM or slightly out of range." Show the before and after code. |
| 2:30-4:00 | App: upload, record a question, stop | Point out the waveform, timer, transcript and latency bar. |
| 4:00-5:30 | Analyze, hover boxes, toggle, resize window | "Coordinates are 0 to 1000. I compute the painted image rectangle, so boxes stay aligned." |
| 5:30-6:00 | Terminal: cd backend && uv run pytest -v | "Media, bounds, chunk splitting and SSE tests pass. The API key stays in .env, which git ignores." |
