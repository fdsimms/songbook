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

/**
 * A window narrower than this (an iPhone with Display Zoom on is 320) sets the transport's buttons closer together, all
 * still 44 points or more, and its clock smaller, so the time is whole with the A/B button beside it.
 */
export const TIGHT_TRANSPORT_BELOW = 360;

/** Whether the transport is drawn tight in a window this wide. */
export function tightTransport(width: number): boolean {
  return width < TIGHT_TRANSPORT_BELOW;
}

/** The smallest `fitDigits` goes. */
const DIGITS_LEAST = 10;

/**
 * The size to draw a line of `chars` digits at so all of it fits in `room` points: `wanted`, or smaller. A digit in
 * the app's widest font is about 0.62 of its size across. The transport's clock shrinks this way, since larger text
 * leaves it less room than it needs and a time cut short says nothing. `room` is 0 before it's measured.
 */
export function fitDigits(room: number, chars: number, wanted: number): number {
  if (room <= 0 || chars <= 0) return wanted;
  return Math.max(DIGITS_LEAST, Math.min(wanted, Math.floor((2 * room) / (0.62 * chars)) / 2));
}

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
  /** The toolbar is one row: Add audio track, Snap and Share, with the rest under More. */
  oneRowToolbar: boolean;
};

/** What the Tracks tab spends on its own controls in this window: a phone gives the timeline as much room as it can. */
export function tracksChrome(width: number, height: number): TracksChrome {
  const phone = Math.min(width, height) < PHONE_BELOW;
  return { foldedBand: phone, narrowByDefault: phone, oneRowToolbar: phone };
}

/** The track controls start narrow when Tracks is less wide than this, between the lyrics and the inspector of a small roomy window: the full ones would take nearly half of it. */
export const WIDE_TRACKS_FROM = 500;

/** The person's choice of track controls (`Settings.trackWidth`), or the default for this window and the width Tracks has in it (`tracksWidth`) until they've chosen. */
export function narrowTracks(choice: 'narrow' | 'wide' | null, width: number, height: number, tracksWidth: number): boolean {
  return choice ? choice === 'narrow' : tracksChrome(width, height).narrowByDefault || tracksWidth < WIDE_TRACKS_FROM;
}

/**
 * How the tracks are named beside the timeline: `wide` with every control, `narrow` with a short name, mute, solo and
 * record, or on a phone held upright `tiles`, only each track's picture, with the picked track's controls above the
 * transport (src/ui/song/TrackDock.tsx). A phone on its side has no height to give those, so it keeps `narrow`.
 */
export type TrackColumn = 'wide' | 'narrow' | 'tiles';

export function trackColumn(narrow: boolean, width: number, height: number): TrackColumn {
  if (!narrow) return 'wide';
  return Math.min(width, height) < PHONE_BELOW && height > width ? 'tiles' : 'narrow';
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
/** What the timeline keeps beside a panel at the right's usual width, so a track's name and some of its clips stay in view. */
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

/** The lyrics sidebar's widths in a roomy window, where its text draws at `WIDE_SCALE`: the least and most its divider is dragged to, and the one it starts at. */
export const LYRICS_RANGE: DockRange = { least: 240, usual: 340, most: 520 };
/** The inspector's widths at the right of Tracks and Takes in a roomy window. */
export const INSPECTOR_RANGE: DockRange = { least: 280, usual: 380, most: 560 };
/** The inspector's usual width while a Drums track's beats are in it: wide enough for the whole bar's 16 steps (`DrumBeats`, `MIN_STEP`). */
export const DRUMS_INSPECTOR_USUAL = 560;
/** The least width Takes or Tracks keeps between the sidebar and the inspector, so a row's name and time stay in view. */
export const TAKES_MIN_W = 320;

/** What the middle keeps beside panes whose widths nobody chose: a timeline of about 320 points beside the narrow track controls. */
export const MIDDLE_USUAL_W = 440;
/** The least the sidebar gives way to for that, so its Edit, Read, Learn and View row stays on one line. */
export const LYRICS_FITS_W = 304;

/** The widths the person's dividers left the lyrics sidebar and the inspector at (`Settings.deskWidths`); null is the usual width. */
export type DeskWidths = { lyrics: number | null; inspector: number | null };

export type DeskPane = { size: number; range: DockRange };

/**
 * How wide the lyrics sidebar and the inspector are in a roomy window of `windowWidth`, and the range each divider moves
 * its pane between. The chosen widths give way when the window is narrower than they need: the inspector first, then the
 * sidebar, down to their least, so the middle keeps `TAKES_MIN_W`. A width nobody chose gives way sooner, in the same order,
 * so the middle opens at `MIDDLE_USUAL_W` in a small window. A pane that is hidden takes no room. With `drums`
 * (a Drums track's beats are in the inspector) the inspector opens at `DRUMS_INSPECTOR_USUAL`, or as near as leaves the middle its least, unless a divider chose a width.
 */
export function deskPanes(windowWidth: number, shown: { lyrics: boolean; inspector: boolean }, chosen: DeskWidths, drums: boolean): { lyrics: DeskPane; inspector: DeskPane } {
  let lyrics = clampDock(chosen.lyrics ?? LYRICS_RANGE.usual, LYRICS_RANGE);
  let inspector = clampDock(chosen.inspector ?? INSPECTOR_RANGE.usual, INSPECTOR_RANGE);
  const room = Math.max(0, windowWidth - TAKES_MIN_W);
  const used = () => (shown.lyrics ? lyrics : 0) + (shown.inspector ? inspector : 0);
  const over = () => Math.max(0, used() - Math.max(0, windowWidth - MIDDLE_USUAL_W));
  if (shown.inspector && chosen.inspector === null) inspector = Math.max(INSPECTOR_RANGE.least, inspector - over());
  if (shown.lyrics && chosen.lyrics === null) lyrics = Math.max(LYRICS_FITS_W, lyrics - over());
  // The steps of a beat need the width, so they take what the middle can spare; the sidebar stays as it was.
  if (shown.inspector && chosen.inspector === null && drums) inspector = Math.max(inspector, Math.min(DRUMS_INSPECTOR_USUAL, room - (shown.lyrics ? lyrics : 0)));
  if (shown.inspector && used() > room) inspector = Math.max(INSPECTOR_RANGE.least, inspector - (used() - room));
  if (shown.lyrics && used() > room) lyrics = Math.max(LYRICS_RANGE.least, lyrics - (used() - room));
  const rangeOf = (base: DockRange, other: number): DockRange => {
    const most = Math.max(base.least, Math.min(base.most, room - other));
    return { least: base.least, usual: Math.min(base === INSPECTOR_RANGE && drums ? DRUMS_INSPECTOR_USUAL : base.usual, most), most };
  };
  return {
    lyrics: { size: lyrics, range: rangeOf(LYRICS_RANGE, shown.inspector ? inspector : 0) },
    inspector: { size: inspector, range: rangeOf(INSPECTOR_RANGE, shown.lyrics ? lyrics : 0) },
  };
}

/**
 * How wide Takes or Tracks is between those panes. A Drums track being open doesn't count, though it widens the
 * inspector, so what follows from this width (`narrowTracks`) doesn't change when a track is picked.
 */
export function deskMiddle(windowWidth: number, shown: { lyrics: boolean; inspector: boolean }, chosen: DeskWidths): number {
  const panes = deskPanes(windowWidth, shown, chosen, false);
  return windowWidth - (shown.lyrics ? panes.lyrics.size : 0) - (shown.inspector ? panes.inspector.size : 0);
}

/** Where a divider's drag leaves its pane: the sidebar grows as the finger moves right, the inspector as it moves left. */
export function deskDrag(pane: 'lyrics' | 'inspector', from: number, dx: number, range: DockRange): number {
  return clampDock(pane === 'lyrics' ? from + dx : from - dx, range);
}

/** `Settings.deskWidths` as saved: a width that isn't a positive number is the usual one. */
export function parseDeskWidths(raw: Record<string, unknown>): DeskWidths {
  const width = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null);
  const saved = raw.deskWidths && typeof raw.deskWidths === 'object' ? (raw.deskWidths as Record<string, unknown>) : {};
  return { lyrics: width(saved.lyrics), inspector: width(saved.inspector) };
}

/**
 * The size a panel's handle left it at, as a share of the Tracks pane's height (at the bottom) or width
 * (at the right), so it keeps its proportion when the window or the phone turns. Null is the usual size.
 */
export type PanelSize = { bottom: number | null; right: number | null };

/**
 * Where a track's, clip's or mixer strip's panel goes: under the timeline. In a
 * roomy window with the inspector shown (`Settings.deskInspector`) it is the inspector at the right, as
 * in a desktop DAW; with the inspector hidden it takes the bottom. On a phone turned sideways it sits at
 * the right, so the timeline keeps its whole height. `pane` is the size of the area the panel shares with the timeline, without the transport bar under it.
 * `chosen` (`Settings.panelSize`) is where the panel's handle left it, kept between `range`'s least and
 * most; the inspector's width is `inspectorWidth` (`deskPanes`), moved by its divider on the song screen, not by a handle.
 */
export function sheetPlacement(window: { width: number; height: number }, pane: { width: number; height: number }, inspector: boolean, chosen: PanelSize, inspectorWidth: number): SheetPlacement {
  const layout = songLayout(window.width, window.height);
  if (layout.split && inspector) return fixedPlacement('right', inspectorWidth);
  const edge: SheetEdge = layout.slimBand ? 'right' : 'bottom';
  const across = edge === 'right' ? pane.width : pane.height;
  // The handle goes all the way, up to the header or to the timeline's far edge: the timeline can be covered, and the handle brings it back.
  const most = Math.max(0, across);
  const least = Math.min(edge === 'right' ? PANEL_MIN_W : PANEL_MIN, most);
  const usual = edge === 'right' ? Math.min(across * 0.5, across - TIMELINE_MIN_W) : across * SHEET_SHARE;
  const range = { least, usual: Math.round(Math.max(least, Math.min(usual, most))), most };
  const share = chosen[edge];
  return { edge, size: share === null ? range.usual : clampDock(share * across, range), range };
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
