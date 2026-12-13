"use client";
import { useEffect, useRef } from "react";

export default function StreamingConsole({ text }: { text: string }) {
  const el = useRef<HTMLPreElement>(null);
  const pinned = useRef(true); // stop auto-scrolling once the user scrolls up

  useEffect(() => {
    if (!text) pinned.current = true;
    if (pinned.current && el.current) el.current.scrollTop = el.current.scrollHeight;
  }, [text]);

  return (
    <pre ref={el} aria-live="polite"
      onScroll={(e) => {
        const t = e.currentTarget;
        pinned.current = t.scrollHeight - t.scrollTop - t.clientHeight < 24;
      }}
      style={{ height: 320, overflowY: "auto", whiteSpace: "pre-wrap", background: "#111",
        color: "#eee", padding: 12 }}>
      {text}
    </pre>
  );
}
