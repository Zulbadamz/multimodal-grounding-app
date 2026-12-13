export interface Rect { x: number; y: number; width: number; height: number }

/** Where object-fit: contain actually paints the image inside its element. */
export function containRect(naturalW: number, naturalH: number, clientW: number, clientH: number): Rect {
  const scale = Math.min(clientW / naturalW, clientH / naturalH);
  const width = naturalW * scale;
  const height = naturalH * scale;
  return { x: (clientW - width) / 2, y: (clientH - height) / 2, width, height };
}

/** [ymin, xmin, ymax, xmax] on 0..1000 -> the same order in element pixels. */
export function projectBox(
  [y0, x0, y1, x1]: [number, number, number, number], r: Rect,
): [number, number, number, number] {
  return [
    r.y + (y0 / 1000) * r.height, r.x + (x0 / 1000) * r.width,
    r.y + (y1 / 1000) * r.height, r.x + (x1 / 1000) * r.width,
  ];
}
