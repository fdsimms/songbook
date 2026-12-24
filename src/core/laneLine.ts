/** A rectangle, in the shape react-native-svg's `Rect` takes. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a line over a track's lane is drawn (src/ui/song/LaneLine.tsx): `off` is the lane between its clips, and `on` is
 * the clips less each one's name, which is `name` wide from its left end and reaches down to `nameBottom`.
 */
export function clearOfClips(clips: readonly { start: number; length: number; name: number }[], pps: number, width: number, height: number, nameBottom: number): { off: Box[]; on: Box[] } {
  const off: Box[] = [];
  const on: Box[] = [];
  const box = (into: Box[], x: number, end: number, y: number, bottom: number) => {
    if (end > x && bottom > y) into.push({ x, y, width: end - x, height: bottom - y });
  };
  let free = 0;
  for (const k of [...clips].sort((a, b) => a.start - b.start)) {
    const x = k.start * pps;
    const end = x + k.length * pps;
    box(off, free, x, 0, height);
    free = Math.max(free, end);
    box(on, x, end, nameBottom, height);
    box(on, x + k.name, end, 0, Math.min(nameBottom, height));
  }
  box(off, free, width, 0, height);
  return { off, on };
}
