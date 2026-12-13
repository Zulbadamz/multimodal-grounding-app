"use client";
import { useEffect, useRef, useState } from "react";
import GroundingCanvas from "@/components/GroundingCanvas";
import MediaUploader from "@/components/MediaUploader";
import StreamingConsole from "@/components/StreamingConsole";
import { streamAnalysis, type Box, type Metrics } from "@/lib/sse_client";

export default function Page() {
  const [image, setImage] = useState<File | null>(null);
  const [src, setSrc] = useState("");
  const [text, setText] = useState("");
  const [transcription, setTranscription] = useState("");
  const [metrics, setMetrics] = useState<Metrics>({});
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);

  const reset = () => { setText(""); setBoxes([]); setError(""); setTranscription(""); setMetrics({}); };

  const submit = async (query: string, audio: File | null) => {
    if (!image) return;
    const controller = new AbortController();
    abort.current = controller;
    const form = new FormData();
    form.append("image", image);
    form.append("query", query);
    if (audio) form.append("audio", audio);
    reset();
    setBusy(true);
    try {
      await streamAnalysis(form, {
        onText: (d) => setText((t) => t + d),
        onBox: (b) => setBoxes((all) => [...all, b]),
        onTranscription: setTranscription,
        onMetrics: (m) => setMetrics((all) => ({ ...all, ...m })),
      }, controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4">
      <h1 className="text-2xl font-bold">Field Inspection Assistant</h1>
      <MediaUploader busy={busy} preview={src} onSubmit={submit}
        onImage={(f) => { reset(); setImage(f); setSrc(URL.createObjectURL(f)); }} />
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">{src && <GroundingCanvas src={src} boxes={boxes} />}</div>
        <div className="min-w-0"><StreamingConsole text={text} transcription={transcription} metrics={metrics} /></div>
      </div>
    </main>
  );
}
