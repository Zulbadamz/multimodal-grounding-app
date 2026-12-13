"use client";
import { useEffect, useRef, useState, type DragEvent } from "react";

interface Props {
  busy: boolean;
  onImage: (file: File) => void;
  onSubmit: (query: string, audio: File | null) => void;
  hasImage: boolean;
}

export default function MediaUploader({ busy, onImage, onSubmit, hasImage }: Props) {
  const [query, setQuery] = useState("");
  const [audio, setAudio] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);

  const pick = (file?: File) => {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) return setError("Use a PNG or JPEG image.");
    setError("");
    onImage(file);
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    if (!busy) pick(e.dataTransfer.files[0]);
  };

  const toggle = async () => {
    if (recording) return recorder.current?.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        // Safari records MP4 rather than WEBM; name the file to match.
        const ext = rec.mimeType.includes("webm") ? "webm" : "mp4";
        setAudio(new File(chunks, `query.${ext}`, { type: rec.mimeType }));
        setRecording(false);
      };
      rec.start();
      recorder.current = rec;
      setAudio(null);
      setRecording(true);
    } catch {
      setError("Microphone unavailable.");
    }
  };

  // Release the microphone if the component unmounts mid-recording.
  useEffect(() => () => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  return (
    <section>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={drop}
        style={{ display: "block", border: "2px dashed #888", padding: 24, textAlign: "center" }}
      >
        Drop a PNG or JPEG here, or click to choose
        <input type="file" accept="image/png,image/jpeg" hidden disabled={busy}
          onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={2000}
          placeholder="What should I look for?" style={{ flex: 1, minWidth: 200 }} />
        <button type="button" onClick={toggle} disabled={busy}>
          {recording ? "Stop recording" : "Record"}
        </button>
        {audio && <button type="button" onClick={() => setAudio(null)}>Remove audio</button>}
        <button type="button" disabled={busy || recording || !hasImage}
          onClick={() => onSubmit(query, audio)}>
          {busy ? "Analyzing..." : "Analyze"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
