"use client";
import { useEffect, useRef, useState } from "react";
import GroundingCanvas from "@/components/GroundingCanvas";
import MediaUploader from "@/components/MediaUploader";
import StreamingConsole from "@/components/StreamingConsole";
import { streamAnalysis, type Box } from "@/lib/sse_client";

export default function Page() {
  const [image, setImage] = useState<File | null>(null);
  const [src, setSrc] = useState("");
  const [text, setText] = useState("");
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  useEffect(() => () => abort.current?.abort(), []);

  const reset = () => { setText(""); setBoxes([]); setError(""); };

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
      }, controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main style={{ maxWidth: 900, margin: "0 auto", display: "grid", gap: 16 }}>
      <h1>Visual Grounding</h1>
      <MediaUploader busy={busy} hasImage={!!image} onSubmit={submit}
        onImage={(f) => { reset(); setImage(f); }} />
      {error && <p role="alert">{error}</p>}
      {src && <div><GroundingCanvas src={src} boxes={boxes} /></div>}
      <StreamingConsole text={text} />
    </main>
  );
}
