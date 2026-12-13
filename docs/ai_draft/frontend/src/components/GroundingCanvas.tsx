"use client";
import { useState } from "react";
import type { Box, Severity } from "@/lib/sse_client";

const COLORS: Record<Severity, string> = { LOW: "#16a34a", MED: "#d97706", HIGH: "#dc2626" };

export default function GroundingCanvas({ src, boxes }: { src: string; boxes: Box[] }) {
  // Percent positioning maps [0,1000] to any rendered size without resize listeners,
  // and HTML labels avoid the text distortion of a stretched SVG.
  const [loaded, setLoaded] = useState("");
  return (
    <div style={{ position: "relative", display: "inline-block", maxWidth: "100%" }}>
      <img src={src} alt="Uploaded" onLoad={() => setLoaded(src)}
        style={{ display: "block", maxWidth: "100%", height: "auto" }} />
      {loaded === src && boxes.map((b, i) => (
        <div key={i} style={{
          position: "absolute", boxSizing: "border-box", border: `2px solid ${COLORS[b.severity]}`,
          left: `${b.xmin / 10}%`, top: `${b.ymin / 10}%`,
          width: `${(b.xmax - b.xmin) / 10}%`, height: `${(b.ymax - b.ymin) / 10}%`,
        }}>
          <span style={{ background: COLORS[b.severity], color: "#fff", fontSize: 12,
            padding: "0 4px", whiteSpace: "nowrap" }}>
            {b.label} ({b.severity})
          </span>
        </div>
      ))}
    </div>
  );
}
