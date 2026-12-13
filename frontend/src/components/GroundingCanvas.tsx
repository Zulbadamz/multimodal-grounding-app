"use client";
import { useEffect, useRef, useState } from "react";
import { containRect, projectBox, type Rect } from "@/lib/projection";
import type { Box, Severity } from "@/lib/sse_client";

const COLORS: Record<Severity, string> = { LOW: "#16a34a", MED: "#d97706", HIGH: "#dc2626" };

export default function GroundingCanvas({ src, boxes }: { src: string; boxes: Box[] }) {
  const img = useRef<HTMLImageElement>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = img.current;
    if (!el) return;
    const measure = () => {
      if (el.naturalWidth && el.clientWidth)
        setRect(containRect(el.naturalWidth, el.naturalHeight, el.clientWidth, el.clientHeight));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("load", measure);
    measure();
    return () => { observer.disconnect(); el.removeEventListener("load", measure); };
  }, [src]);

  const active = hover === null ? null : boxes[hover];

  return (
    <section className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" role="switch" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
        Show bounding boxes ({boxes.length})
      </label>
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} src={src} alt="Uploaded" className="block h-[60vh] w-full object-contain" />
        {rect && visible && (
          <svg className="absolute inset-0 h-full w-full overflow-visible">
            {boxes.map((b, i) => {
              const [top, left, bottom, right] = projectBox(b.box_2d, rect);
              const text = `${b.label} · ${b.severity}`;
              const labelW = text.length * 7 + 8;
              return (
                <g key={i} className="box-in" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <rect data-testid="box" x={left} y={top} width={right - left} height={bottom - top}
                    fill={COLORS[b.severity]} fillOpacity={hover === i ? 0.25 : 0.04}
                    stroke={COLORS[b.severity]} strokeWidth={hover === i ? 4 : 2} />
                  {/* keep the label inside the image at the edges */}
                  <g transform={`translate(${Math.max(rect.x, Math.min(left, rect.x + rect.width - labelW))},${Math.max(rect.y, top - 18)})`}>
                    <rect width={labelW} height={18} fill={COLORS[b.severity]} />
                    <text x={4} y={13} fill="white" fontSize={12} fontFamily="monospace">{text}</text>
                  </g>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <p className="min-h-6 text-sm">
        {active ? (
          <>
            <span className="mr-2 rounded px-2 py-0.5 text-white" style={{ background: COLORS[active.severity] }}>{active.severity}</span>
            <b>{active.label}</b> · [ymin, xmin, ymax, xmax] = [{active.box_2d.map(Math.round).join(", ")}]
          </>
        ) : "Hover a box to inspect it."}
      </p>
    </section>
  );
}
