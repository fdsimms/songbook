/**
 * How the song screen is laid out for the window it's in. A roomy window at least this wide (the Mac,
 * an iPad) shows lyrics beside the recordings.
 */
export const WIDE_FROM = 860;

/**
 * A window shorter than this and wider than tall is a phone turned sideways: the stacked band takes
 * a quarter of the height, so it shrinks to one row and the three tabs stay, each with the whole width. An iPad's landscape height is 744 or more.
 */
export const LANDSCAPE_BELOW = 500;

/**
 * A phone turned sideways at least this wide, on the Lyrics tab, shows the Takes list beside the words
 * (an iPhone 14's 844 qualifies, a 667 does not: each half would be too narrow to read).
 */
export const LYRICS_BESIDE_FROM = 780;

export type SongLayout = {
  /**
   * The desktop layout of a roomy window: a toolbar with the transport, the lyrics in a sidebar on the left,
   * Takes or Tracks beside them, an inspector at the right and a status bar along the bottom,
   * instead of three tabs. Never on a phone, which gives the recordings the whole width.
   */
  split: boolean;
  /** The title and tabs share one row of the band. */
  slimBand: boolean;
  /** Only on the Lyrics tab: Takes sit beside the words, so a take can be played while writing. Takes and Tracks still get the whole width. */
  lyricsBeside: boolean;
};

export function songLayout(width: number, height: number): SongLayout {
  const slimBand = width > height && height < LANDSCAPE_BELOW;
  return { split: !slimBand && width >= WIDE_FROM, slimBand, lyricsBeside: slimBand && width >= LYRICS_BESIDE_FROM };
}

/**
 * What the song toolbar of a roomy window has room for, measured in points (`DeskToolbar`). The right-hand buttons
 * never give up room, so they can't run into the transport, and Back stays; what gives is the song's name, and then the
 * readout's tempo, time signature and key (the lyrics sidebar and Song details show them too). `center` is the
 * transport and readout as drawn now, `songReadout` the tempo, time and key cells' width when last drawn, so the answer
 * is the same whether they're showing or not.
 */
export function deskShowsSongReadout(m: { room: number; center: number; actions: number; songReadout: number; showing: boolean }): boolean {
  const full = m.showing ? m.center : m.center + m.songReadout;
  return full + m.actions <= m.room;
}

/** How much larger text and the controls around it draw in a roomy window (an iPad, a Mac window). */
export const WIDE_SCALE = 1.2;

/**
 * Whether the window has room for the roomy layout: wide enough for lyrics beside the recordings, and
 * tall enough that it isn't a phone turned sideways, where the same width is only 390 or so tall.
 */
export function isRoomy(width: number, height: number): boolean {
  return width >= WIDE_FROM && height >= LANDSCAPE_BELOW;
}

/** The multiplier on text and on buttons and tiles for this window: 1 on a phone, `WIDE_SCALE` in a roomy window. */
export function wideScale(width: number, height: number): number {
  return isRoomy(width, height) ? WIDE_SCALE : 1;
}

/**
 * The widest a screen's content grows, for a screen that reads at `base` on a phone. The text is larger
 * in a roomy window, so the column grows with it and a line holds as many words as it did.
 */
export function contentMax(base: number, width: number, height: number): number {
  return Math.round(base * wideScale(width, height));
}

/** The widest a screen's content grows on a phone, by what the screen holds (`contentMax` widens each in a roomy window). */
export const COLUMN = {
  /** Lists of songs, albums and setlists. */
  list: 760,
  /** Settings, scraps and other screens of rows and forms. */
  form: 720,
  /** Ear training's drill. */
  drill: 560,
} as const;

/** A window whose shorter side is under this is a phone, upright or sideways. An iPad's is 744 or more. */
export const PHONE_BELOW = 600;

export type TracksChrome = {
  /**
   * The band's big title is folded away on the Tracks tab: the title sits in the button row and the tabs under it. One row
   * (`slimBand`) would leave a phone's width no room for the title beside three tabs and the undo, redo and more buttons.
   */
  foldedBand: boolean;
  /** The track controls start narrow: the name, mute, solo and record, with volume and pan in the track's panel. */
  narrowByDefault: boolean;
  /** The toolbar is one row: Add track, Snap and Share, with the rest under More. */
  oneRowToolbar: boolean;
};

/** What the Tracks tab spends on its own controls in this window: a phone gives the timeline as much room as it can. */
export function tracksChrome(width: number, height: number): TracksChrome {
  const phone = Math.min(width, height) < PHONE_BELOW;
  return { foldedBand: phone, narrowByDefault: phone, oneRowToolbar: phone };
}

/** The person's choice of track controls (`Settings.trackWidth`), or this window's default until they've chosen. */
export function narrowTracks(choice: 'narrow' | 'wide' | null, width: number, height: number): boolean {
  return choice ? choice === 'narrow' : tracksChrome(width, height).narrowByDefault;
}

export type SheetEdge = 'bottom' | 'right';

export type SheetPlacement = {
  /** Under the timeline, or beside it. */
  edge: SheetEdge;
  /** Its height at the bottom, or its width at the right, in points. */
  size: number;
  /** The sizes its handle moves it between. */
  range: DockRange;
};

/** The share of the Tracks pane a panel at the bottom takes. */
export const SHEET_SHARE = 0.45;
/** The least the timeline keeps above a panel at the bottom, so the ruler and a track stay in view. */
export const TIMELINE_MIN = 200;
/** The least the timeline keeps beside a panel at the right, so a track's name and some of its clips stay in view. */
export const TIMELINE_MIN_W = 240;
/** The least height a panel at the bottom is dragged down to, so its header and a row stay in view. */
export const PANEL_MIN = 160;
/** The least width a panel at the right is dragged in to, so its sliders stay usable. */
export const PANEL_MIN_W = 280;

/** How far past its least size a panel's handle is dragged before the panel is put away. */
export const DOCK_DRAG_BY = 60;
/** Less than this, in both directions, and a drag on the handle is a tap. */
export const DOCK_TAP_WITHIN = 8;
/** How much a panel grows or shrinks per VoiceOver swipe on its handle. */
export const DOCK_STEP = 80;

/** The sizes a panel's handle moves it between: its least, the one it opens at, and its most. */
export type DockRange = { least: number; usual: number; most: number };

/** Where a panel's handle lets go: the size the panel stays at, or away. */
export type DockDrop = { kind: 'size'; size: number } | { kind: 'close' };

/** A size kept between a panel's least and most. */
export function clampDock(size: number, range: DockRange): number {
  return Math.round(Math.min(range.most, Math.max(range.least, size)));
}

/**
 * What a drag of a panel's handle ends in. The panel stays where the handle lets go, between its least
 * and its most: under the timeline, up makes it taller and down shorter; beside it, left makes it wider
 * and right narrower. Let go more than `DOCK_DRAG_BY` past its least and it is put away. A tap on the
 * handle under the timeline makes it as tall as it goes, or back to its usual height when it already is.
 */
export function dockDrop(edge: SheetEdge, from: number, dx: number, dy: number, range: DockRange): DockDrop {
  const tap = Math.abs(dy) < DOCK_TAP_WITHIN && Math.abs(dx) < DOCK_TAP_WITHIN;
  if (tap) return { kind: 'size', size: edge === 'right' ? from : from >= range.most - 1 ? range.usual : range.most };
  const to = from - (edge === 'right' ? dx : dy);
  if (to < range.least - DOCK_DRAG_BY) return { kind: 'close' };
  return { kind: 'size', size: clampDock(to, range) };
}

/** Where a panel follows the finger while its handle is held: anywhere up to its most, below its least toward away. */
export function dockDrag(edge: SheetEdge, from: number, dx: number, dy: number, range: DockRange): number {
  return Math.min(range.most, Math.max(0, from - (edge === 'right' ? dx : dy)));
}

/** The inspector's width at the right of Tracks and Takes in a roomy window, where its text draws at `WIDE_SCALE`. */
export const INSPECTOR_W = 380;
/** The lyrics sidebar's width in a roomy window. */
export const LYRICS_SIDEBAR_W = 340;

/**
 * The size a panel's handle left it at, as a share of the Tracks pane's height (at the bottom) or width
 * (at the right), so it keeps its proportion when the window or the phone turns. Null is the usual size.
 */
export type PanelSize = { bottom: number | null; right: number | null };

/**
 * Where a track's, clip's or mixer strip's panel goes: under the timeline, which stays in view above it. In a
 * roomy window with the inspector shown (`Settings.deskInspector`) it is the inspector at the right, as
 * in a desktop DAW; with the inspector hidden it takes the bottom. On a phone turned sideways it sits at
 * the right, so the timeline keeps its whole height. `pane` is the Tracks pane's own size, transport included.
 * `chosen` (`Settings.panelSize`) is where the panel's handle left it, kept between `range`'s least and
 * most; the inspector has no handle and keeps its width.
 */
export function sheetPlacement(window: { width: number; height: number }, pane: { width: number; height: number }, inspector: boolean, chosen: PanelSize): SheetPlacement {
  const layout = songLayout(window.width, window.height);
  if (layout.split && inspector) return fixedPlacement('right', INSPECTOR_W);
  const edge: SheetEdge = layout.slimBand ? 'right' : 'bottom';
  const across = edge === 'right' ? pane.width : pane.height;
  const most = Math.max(0, across - (edge === 'right' ? TIMELINE_MIN_W : TIMELINE_MIN));
  const least = Math.min(edge === 'right' ? PANEL_MIN_W : PANEL_MIN, most);
  const usual = Math.round(Math.max(least, Math.min(across * (edge === 'right' ? 0.5 : SHEET_SHARE), most)));
  const range = { least, usual, most };
  const share = chosen[edge];
  return { edge, size: share === null ? usual : clampDock(share * across, range), range };
}

function fixedPlacement(edge: SheetEdge, size: number): SheetPlacement {
  return { edge, size, range: { least: size, usual: size, most: size } };
}

/** `Settings.panelSize` as saved. A panel dragged up tall before it could be dragged to any height (`tallPanel`) stays as tall as it goes. */
export function parsePanelSize(raw: Record<string, unknown>): PanelSize {
  const share = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1 ? v : null);
  const saved = raw.panelSize && typeof raw.panelSize === 'object' ? (raw.panelSize as Record<string, unknown>) : null;
  if (!saved) return { bottom: raw.tallPanel === true ? 1 : null, right: null };
  return { bottom: share(saved.bottom), right: share(saved.right) };
}

/** The share of the pane a panel's handle left it at, for `Settings.panelSize`. */
export function panelShare(size: number, pane: { width: number; height: number }, edge: SheetEdge): number | null {
  const across = edge === 'right' ? pane.width : pane.height;
  return across > 0 ? size / across : null;
}
