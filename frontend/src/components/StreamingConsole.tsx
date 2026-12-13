"use client";
import { useEffect, useRef } from "react";
import Markdown from "react-markdown";
import type { Metrics } from "@/lib/sse_client";

interface Props { text: string; transcription: string; metrics: Metrics }

export default function StreamingConsole({ text, transcription, metrics }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    if (!text) pinned.current = true;
    if (pinned.current && el.current) el.current.scrollTop = el.current.scrollHeight;
  }, [text]);

  const fmt = (v?: number) => (v === undefined ? "–" : `${v} ms`);
  return (
    <section className="space-y-2">
      {transcription && <p className="rounded border p-2"><b>You said:</b> {transcription}</p>}
      <div ref={el} aria-live="polite"
        onScroll={(e) => {
          const t = e.currentTarget;
          pinned.current = t.scrollHeight - t.scrollTop - t.clientHeight < 24;
        }}
        className="markdown h-80 overflow-y-auto rounded bg-neutral-900 p-3 text-neutral-100">
        <Markdown>{text}</Markdown>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center text-sm">
        {([["Transcription", metrics.transcription_ms], ["First token", metrics.ttft_ms], ["Total", metrics.total_ms]] as const).map(([k, v]) => (
          <div key={k} className="rounded border p-2"><dt>{k}</dt><dd className="font-mono">{fmt(v)}</dd></div>
        ))}
      </dl>
    </section>
  );
}
