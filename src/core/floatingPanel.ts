/**
 * Floating panels: a sheet that, in a roomy window (an iPad, a Mac window), floats over the song screen
 * instead of covering it, so it can be dragged out of the way and resized while the song behind it stays
 * in use (src/ui/FloatingPanel.tsx). Where it is and how big is decided here, in points of the area it
 * floats in, so it's tested.
 */

export interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PanelArea {
  width: number;
  height: number;
}

/** The smallest a panel resizes to: narrow enough to sit beside the song, wide enough for a row of buttons. */
export const PANEL_MIN: PanelArea = { width: 420, height: 360 };

/** Panels remembered per device, by the panel's id (Settings.panels). One that isn't there opens at `startPanel`. */
export type PanelMemory = Record<string, PanelRect>;

/** Fits `rect` inside `area`: no smaller than `PANEL_MIN` (or the area, if that is smaller) and never past an edge. */
export function fitPanel(rect: PanelRect, area: PanelArea): PanelRect {
  const width = Math.round(Math.min(Math.max(rect.width, PANEL_MIN.width), area.width));
  const height = Math.round(Math.min(Math.max(rect.height, PANEL_MIN.height), area.height));
  return {
    width,
    height,
    x: Math.round(Math.min(Math.max(rect.x, 0), area.width - width)),
    y: Math.round(Math.min(Math.max(rect.y, 0), area.height - height)),
  };
}

/** Where a panel opens the first time: `want` in size, centered horizontally and a little below the top. */
export function startPanel(area: PanelArea, want: PanelArea): PanelRect {
  const width = Math.min(want.width, area.width);
  return fitPanel({ x: (area.width - width) / 2, y: Math.min(60, area.height * 0.08), width, height: want.height }, area);
}

/** `start` dragged by (dx, dy), kept inside `area`. */
export function movePanel(start: PanelRect, dx: number, dy: number, area: PanelArea): PanelRect {
  return fitPanel({ ...start, x: start.x + dx, y: start.y + dy }, area);
}

/** `start` with its bottom right corner dragged by (dx, dy), kept inside `area`. The top left stays put. */
export function resizePanel(start: PanelRect, dx: number, dy: number, area: PanelArea): PanelRect {
  const width = Math.min(Math.max(start.width + dx, PANEL_MIN.width), area.width - start.x);
  const height = Math.min(Math.max(start.height + dy, PANEL_MIN.height), area.height - start.y);
  return fitPanel({ ...start, width, height }, area);
}

/** The panels a settings file holds; an entry that isn't four finite numbers is dropped. */
export function parsePanels(raw: unknown): PanelMemory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: PanelMemory = {};
  for (const [id, r] of Object.entries(raw as Record<string, unknown>)) {
    if (!r || typeof r !== 'object') continue;
    const { x, y, width, height } = r as Record<string, unknown>;
    if ([x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))) {
      out[id] = { x: x as number, y: y as number, width: width as number, height: height as number };
    }
  }
  return out;
}
