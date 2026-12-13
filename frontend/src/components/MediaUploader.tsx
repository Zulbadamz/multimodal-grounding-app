"use client";
import { Mic, Square, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Props {
  busy: boolean;
  preview: string;
  onImage: (file: File) => void;
  onSubmit: (query: string, audio: File | null) => void;
}

const EXT: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4" };

export default function MediaUploader({ busy, preview, onImage, onSubmit }: Props) {
  const [query, setQuery] = useState("");
  const [audio, setAudio] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const cleanup = useRef<() => void>(() => {});

  const pick = (file?: File) => {
    if (!file || busy) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) return setError("Use a PNG or JPEG image.");
    setError("");
    onImage(file);
  };

  const start = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setError("Microphone unavailable. Allow access, and use localhost or HTTPS.");
    }
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let frame = 0;
    const draw = () => {
      const c = wave.current;
      const g = c?.getContext("2d");
      if (c && g) {
        analyser.getByteTimeDomainData(samples);
        g.clearRect(0, 0, c.width, c.height);
        g.strokeStyle = "#dc2626";
        g.beginPath();
        samples.forEach((v, i) => g.lineTo((i / samples.length) * c.width, (v / 255) * c.height));
        g.stroke();
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    cleanup.current = () => {
      cleanup.current = () => {};
      cancelAnimationFrame(frame);
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    };
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      cleanup.current();
      const mime = rec.mimeType.split(";")[0];
      setAudio(new File(chunks, `audio.${EXT[mime] ?? "webm"}`, { type: rec.mimeType }));
      setRecording(false);
    };
    rec.start();
    recorder.current = rec;
    setAudio(null);
    setSeconds(0);
    setError("");
    setRecording(true);
  };

  // Release the microphone if the component unmounts mid-recording.
  useEffect(() => () => cleanup.current(), []);

  const btn = "flex items-center gap-2 rounded border px-3 py-2 disabled:opacity-40";
  return (
    <section className="space-y-3">
      <label onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
        className="flex cursor-pointer items-center justify-center gap-3 rounded-lg border-2 border-dashed p-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="Thumbnail" className="h-14 rounded" /> : <Upload />}
        Drop a PNG or JPEG here, or click to choose
        <input data-testid="file" type="file" accept="image/png,image/jpeg" className="hidden"
          onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={2000}
          placeholder="Type a question, or record one" className="min-w-48 flex-1 rounded border px-3 py-2" />
        <button type="button" className={btn} disabled={busy}
          onClick={() => (recording ? recorder.current?.stop() : start())}>
          {recording ? <><Square size={16} /> Stop ({seconds}s)</> : <><Mic size={16} /> Record</>}
        </button>
        {audio && <button type="button" className={btn} onClick={() => setAudio(null)}><X size={16} /> Remove audio</button>}
        <button type="button" className={`${btn} bg-blue-600 text-white`} disabled={busy || recording || !preview}
          onClick={() => onSubmit(query, audio)}>
          {busy ? "Analyzing..." : "Analyze"}
        </button>
      </div>
      {recording && <canvas ref={wave} width={600} height={40} className="w-full" />}
      {error && <p role="alert" className="text-red-600">{error}</p>}
    </section>
  );
}
