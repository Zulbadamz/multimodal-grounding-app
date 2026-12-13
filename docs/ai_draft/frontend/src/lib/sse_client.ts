export type Severity = "LOW" | "MED" | "HIGH";

export interface Box {
  label: string;
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
  severity: Severity;
}

export interface StreamHandlers {
  onText: (delta: string) => void;
  onBox: (box: Box) => void;
}

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// EventSource cannot POST, so parse the SSE stream from fetch.
export async function streamAnalysis(
  form: FormData,
  handlers: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API}/api/analyze`, { method: "POST", body: form, signal });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : `Request failed (${res.status})`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    // A trailing \r may be half of a \r\n, so leave it for the next read.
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
      if (event === "text") handlers.onText(payload.delta);
      else if (event === "box") handlers.onBox(payload as Box);
      else if (event === "error") throw new Error(payload.message);
      else if (event === "done") return;
    }
  }
  throw new Error("Stream ended unexpectedly");
}
