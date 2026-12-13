export type Severity = "LOW" | "MED" | "HIGH";
export interface Box { label: string; box_2d: [number, number, number, number]; severity: Severity }
export interface Metrics { transcription_ms?: number; ttft_ms?: number; total_ms?: number }

export interface StreamHandlers {
  onText: (delta: string) => void;
  onBox: (box: Box) => void;
  onTranscription: (text: string) => void;
  onMetrics: (m: Metrics) => void;
}

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// EventSource cannot POST, so parse the SSE stream from fetch.
export async function streamAnalysis(form: FormData, h: StreamHandlers, signal: AbortSignal) {
  const res = await fetch(`${API}/api/analyze`, { method: "POST", body: form, signal });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : `Request failed (${res.status})`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const blocks = buffer.replace(/\r\n/g, "\n").split("\n\n");
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        let event = "message";
        const data: string[] = [];
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
        }
        if (!data.length) continue; // keep-alive comment
        const payload = JSON.parse(data.join("\n"));
        if (event === "text") h.onText(payload.delta);
        else if (event === "box") h.onBox(payload);
        else if (event === "transcription") h.onTranscription(payload.text);
        else if (event === "metrics") h.onMetrics(payload);
        else if (event === "error") throw new Error(payload.message);
        else if (event === "done") return;
      }
    }
    throw new Error("Stream ended unexpectedly");
  } finally {
    reader.cancel().catch(() => {});
  }
}
