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

/**
 * How the tracks are named beside the timeline: `wide` with every control, `narrow` with a short name, mute, solo and
 * record, or on a phone held upright `tiles`, only each track's picture, with the picked track's controls above the
 * transport (src/ui/song/TrackDock.tsx). A phone on its side has no height to give those, so its smallest is `narrow`.
 */
export type TrackColumn = 'wide' | 'narrow' | 'tiles';

/** The person's choice of column (`Settings.trackWidth`): the smallest the window has, `names` (`narrow`, on a phone held upright too) or `wide`. */
export type TrackWidth = 'narrow' | 'names' | 'wide';

export function isTrackWidth(value: unknown): value is TrackWidth {
  return value === 'narrow' || value === 'names' || value === 'wide';
}

/** The columns this window has, smallest first: what dragging the track controls moves between (src/ui/song/ColumnDrag.tsx). */
export function trackColumns(width: number, height: number): TrackColumn[] {
  return Math.min(width, height) < PHONE_BELOW && height > width ? ['tiles', 'narrow', 'wide'] : ['narrow', 'wide'];
}

/**
 * The column to show: the person's choice (`Settings.trackWidth`), or until they've chosen the default for this window
 * and the width Tracks has in it (`tracksWidth`). Rows pinched to their shortest (`compactRows`, src/core/trackHeight.ts)
 * have no room for every control, so there `wide` shows as `narrow`.
 */
export function trackColumn(choice: TrackWidth | null, compactRows: boolean, width: number, height: number, tracksWidth: number): TrackColumn {
  const smallest = trackColumns(width, height)[0];
  if (choice === 'narrow') return smallest;
  if (choice === 'names') return 'narrow';
  if (choice === 'wide') return compactRows ? 'narrow' : 'wide';
  return compactRows || tracksChrome(width, height).narrowByDefault || tracksWidth < WIDE_TRACKS_FROM ? smallest : 'wide';
}

/** The choice that a column dragged to in this window is remembered as: the smallest one here is the smallest in any window. */
export function trackWidthOf(column: TrackColumn, width: number, height: number): TrackWidth {
  if (column === 'wide') return 'wide';
  return column === trackColumns(width, height)[0] ? 'narrow' : 'names';
}

/** The column whose width is nearest to where a drag has brought the edge of one that was `from` wide. */
export function draggedColumn(columns: readonly TrackColumn[], widths: Record<TrackColumn, number>, from: number, dx: number): TrackColumn {
  const to = from + dx;
  return columns.reduce((best, c) => (Math.abs(widths[c] - to) < Math.abs(widths[best] - to) ? c : best));
}

/** Whether a finger on the track controls is dragging them wider or narrower: clearly more sideways than up or down, so the page still scrolls and a tap or a touch and hold still works. */
export function isColumnDrag(dx: number, dy: number): boolean {
  return Math.abs(dx) > COLUMN_DRAG_FROM && Math.abs(dx) > Math.abs(dy) * 2;
}
const COLUMN_DRAG_FROM = 8;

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
/** The tallest an editor of the picked track opens at, on an iPad held upright: past this it has room to spare and the timeline shows more. */
export const EDITOR_TALLEST = 640;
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
/** The least width Takes or Tracks keeps between the sidebar and the inspector, so a row's name and time stay in view. */
export const TAKES_MIN_W = 320;

/** What the middle keeps beside panes whose widths nobody chose: a timeline of about 320 points beside the narrow track controls. */
export const MIDDLE_USUAL_W = 440;
/** The least the sidebar gives way to for that, so the bar its words are typed with (WritingBar.tsx) keeps its four tabs on one line. */
export const LYRICS_FITS_W = 304;

/** The widths the person's dividers left the lyrics sidebar and the inspector at (`Settings.deskWidths`); null is the usual width. */
export type DeskWidths = { lyrics: number | null; inspector: number | null };

export type DeskPane = { size: number; range: DockRange };

/**
 * How wide the lyrics sidebar and the inspector are in a roomy window of `windowWidth`, and the range each divider moves
 * its pane between. The chosen widths give way when the window is narrower than they need: the inspector first, then the
 * sidebar, down to their least, so the middle keeps `TAKES_MIN_W`. A width nobody chose gives way sooner, in the same order,
 * so the middle opens at `MIDDLE_USUAL_W` in a small window. A pane that is hidden takes no room.
 */
export function deskPanes(windowWidth: number, shown: { lyrics: boolean; inspector: boolean }, chosen: DeskWidths): { lyrics: DeskPane; inspector: DeskPane } {
  let lyrics = clampDock(chosen.lyrics ?? LYRICS_RANGE.usual, LYRICS_RANGE);
  let inspector = clampDock(chosen.inspector ?? INSPECTOR_RANGE.usual, INSPECTOR_RANGE);
  const room = Math.max(0, windowWidth - TAKES_MIN_W);
  const used = () => (shown.lyrics ? lyrics : 0) + (shown.inspector ? inspector : 0);
  const over = () => Math.max(0, used() - Math.max(0, windowWidth - MIDDLE_USUAL_W));
  if (shown.inspector && chosen.inspector === null) inspector = Math.max(INSPECTOR_RANGE.least, inspector - over());
  if (shown.lyrics && chosen.lyrics === null) lyrics = Math.max(LYRICS_FITS_W, lyrics - over());
  if (shown.inspector && used() > room) inspector = Math.max(INSPECTOR_RANGE.least, inspector - (used() - room));
  if (shown.lyrics && used() > room) lyrics = Math.max(LYRICS_RANGE.least, lyrics - (used() - room));
  const rangeOf = (base: DockRange, other: number): DockRange => {
    const most = Math.max(base.least, Math.min(base.most, room - other));
    return { least: base.least, usual: Math.min(base.usual, most), most };
  };
  return {
    lyrics: { size: lyrics, range: rangeOf(LYRICS_RANGE, shown.inspector ? inspector : 0) },
    inspector: { size: inspector, range: rangeOf(INSPECTOR_RANGE, shown.lyrics ? lyrics : 0) },
  };
}

/** How wide Takes or Tracks is between those panes. */
export function deskMiddle(windowWidth: number, shown: { lyrics: boolean; inspector: boolean }, chosen: DeskWidths): number {
  const panes = deskPanes(windowWidth, shown, chosen);
  return windowWidth - (shown.lyrics ? panes.lyrics.size : 0) - (shown.inspector ? panes.inspector.size : 0);
}

/** What the drawer along the bottom of Tracks in a roomy window shows: the mixer, the picked track's effects, or its part (a Drums track's beat, a Keys track's notes). */
export type DrawerTab = 'mixer' | 'effects' | 'part';
/** How tall the drawer was dragged, for the mixer and for the rest; null is the usual height. */
export type DrawerSizes = { mixer: number | null; panel: number | null };

/** The mixer's strips are taller than a row of cards or a beat, so its usual height is its own. */
const DRAWER_USUAL = { mixer: 468, panel: 344 };
/** The most of the window each opens at. */
const DRAWER_SHARE = { mixer: 0.6, panel: 0.5 };
const DRAWER_LEAST = 180;
/** What the toolbar, the status bar and a few rows of the timeline keep above and below it. */
const DRAWER_LEAVES = 300;

/** Which of `DrawerSizes` a tab's height is kept in. */
export const drawerSizeKey = (tab: DrawerTab): keyof DrawerSizes => (tab === 'mixer' ? 'mixer' : 'panel');

/** How tall the drawer is in a window of `windowHeight`, and the heights its edge moves between. */
export function drawerPane(windowHeight: number, tab: DrawerTab, chosen: DrawerSizes): DeskPane {
  const key = drawerSizeKey(tab);
  const most = Math.max(DRAWER_LEAST, windowHeight - DRAWER_LEAVES);
  const usual = clampDock(Math.min(DRAWER_USUAL[key], windowHeight * DRAWER_SHARE[key]), { least: DRAWER_LEAST, usual: 0, most });
  const range = { least: DRAWER_LEAST, usual, most };
  return { size: clampDock(chosen[key] ?? usual, range), range };
}

/** How tall the drawer is made while the keys have their effects over them, and what it then leaves of the window above it. */
const DRAWER_WITH_EFFECTS = 530;
const EFFECTS_LEAVE = 180;

/** The drawer's height, `size` being its own, while effect cards are over the keys: more than it can be dragged to in a short window, since the timeline isn't needed then. */
export function drawerWithEffects(windowHeight: number, size: number): number {
  return Math.max(size, Math.min(DRAWER_WITH_EFFECTS, windowHeight - EFFECTS_LEAVE));
}

/** `Settings.drawerSizes` as saved: a height that isn't a positive number is the usual one. */
export function parseDrawerSizes(raw: Record<string, unknown>): DrawerSizes {
  const saved = raw.drawerSizes && typeof raw.drawerSizes === 'object' ? (raw.drawerSizes as Record<string, unknown>) : {};
  return { mixer: savedSize(saved.mixer), panel: savedSize(saved.panel) };
}

/** A size kept in the settings, or null for one that isn't. */
const savedSize = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

/** Where a divider's drag leaves its pane: the sidebar grows as the finger moves right, the inspector as it moves left. */
export function deskDrag(pane: 'lyrics' | 'inspector', from: number, dx: number, range: DockRange): number {
  return clampDock(pane === 'lyrics' ? from + dx : from - dx, range);
}

/** `Settings.deskWidths` as saved: a width that isn't a positive number is the usual one. */
export function parseDeskWidths(raw: Record<string, unknown>): DeskWidths {
  const saved = raw.deskWidths && typeof raw.deskWidths === 'object' ? (raw.deskWidths as Record<string, unknown>) : {};
  return { lyrics: savedSize(saved.lyrics), inspector: savedSize(saved.inspector) };
}

/**
 * The size a panel's handle left it at, as a share of the Tracks pane's height (at the bottom, `editor` for a beat's,
 * some notes' or a track's effects, which open taller) or width (at the right), so it keeps its proportion when the
 * window or the phone turns. Null is the usual size.
 */
export type PanelSize = { bottom: number | null; right: number | null; editor: number | null };

/**
 * Where a track's, clip's or mixer strip's panel goes: under the timeline. In a
 * roomy window with the inspector shown (`Settings.deskInspector`) it is the inspector at the right, as
 * in a desktop DAW; with the inspector hidden it takes the bottom. On a phone turned sideways it sits at
 * the right, so the timeline keeps its whole height. `pane` is the size of the area the panel shares with the timeline, without the transport bar under it.
 * `chosen` (`Settings.panelSize`) is where the panel's handle left it, kept between `range`'s least and
 * most; the inspector's width is `inspectorWidth` (`deskPanes`), moved by its divider on the song screen, not by a handle.
 * An editor of the picked track (a beat, notes, the effects) needs the height more than the timeline does, so under the
 * timeline it opens leaving `leaves` of it, the track's own lane (`editorLeaves`); null for any other panel. `wantsWidth` is a panel that
 * needs the width (the notes, whose keys run along it), which stays under the timeline on a phone turned sideways.
 */
export function sheetPlacement(window: { width: number; height: number }, pane: { width: number; height: number }, inspector: boolean, chosen: PanelSize, inspectorWidth: number, leaves: number | null, wantsWidth = false): SheetPlacement {
  const layout = songLayout(window.width, window.height);
  if (layout.split && inspector) return fixedPlacement('right', inspectorWidth);
  const edge: SheetEdge = layout.slimBand && !wantsWidth ? 'right' : 'bottom';
  const across = edge === 'right' ? pane.width : pane.height;
  // The handle goes all the way, up to the header or to the timeline's far edge: the timeline can be covered, and the handle brings it back.
  const most = Math.max(0, across);
  const least = Math.min(edge === 'right' ? PANEL_MIN_W : PANEL_MIN, most);
  const usual = edge === 'right' ? Math.min(across * 0.5, across - TIMELINE_MIN_W) : leaves === null ? across * SHEET_SHARE : Math.max(across * SHEET_SHARE, Math.min(EDITOR_TALLEST, across - leaves));
  const range = { least, usual: Math.round(Math.max(least, Math.min(usual, most))), most };
  const share = chosen[panelSizeKey(edge, leaves !== null)];
  return { edge, size: share === null ? range.usual : clampDock(share * across, range), range };
}

function fixedPlacement(edge: SheetEdge, size: number): SheetPlacement {
  return { edge, size, range: { least: size, usual: size, most: size } };
}

/** The least an editor needs under the timeline on a phone, for its rows to have room between its buttons: on the shortest it covers the timeline until it's closed or its handle is pulled down. */
export const EDITOR_LEAST = 440;

/** How much of the timeline an editor under it leaves (`sheetPlacement`): the picked track's own row, or less on a short phone (`EDITOR_LEAST`). */
export const editorLeaves = (rowH: number, paneHeight: number): number => Math.max(0, Math.min(rowH + 12, paneHeight - EDITOR_LEAST));

/**
 * How far to scroll something `height` tall whose top is `top` points down a view `view` tall so all of it shows, with
 * `room` to spare: 0 when it already does, and as far as its top for one taller than the view.
 */
export function scrollToShow(it: { top: number; height: number }, view: number, room: number): number {
  const past = it.top + it.height + room - view;
  if (past > 0) return Math.min(past, it.top - room);
  return Math.min(0, it.top - room);
}

/**
 * How far down a list opens, so the row picked in it shows with `room` around it: 0 when it does from the top. One
 * whose `settings` open under it is given half the view, since they're read after the list opens and grow as they arrive.
 */
export function listOpensAt(row: { top: number; height: number }, view: number, room: number, settings: boolean): number {
  return Math.max(0, scrollToShow({ top: row.top, height: settings ? Math.max(row.height, view / 2) : row.height }, view, room));
}

/** Which of `PanelSize` a panel's size is kept in. */
export const panelSizeKey = (edge: SheetEdge, editor: boolean): keyof PanelSize => (edge === 'bottom' && editor ? 'editor' : edge);

/** `Settings.panelSize` as saved. A panel dragged up tall before it could be dragged to any height (`tallPanel`) stays as tall as it goes. */
export function parsePanelSize(raw: Record<string, unknown>): PanelSize {
  const share = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1 ? v : null);
  const saved = raw.panelSize && typeof raw.panelSize === 'object' ? (raw.panelSize as Record<string, unknown>) : null;
  if (!saved) return { bottom: raw.tallPanel === true ? 1 : null, right: null, editor: null };
  return { bottom: share(saved.bottom), right: share(saved.right), editor: share(saved.editor) };
}

/** The share of the pane a panel's handle left it at, for `Settings.panelSize`. */
export function panelShare(size: number, pane: { width: number; height: number }, edge: SheetEdge): number | null {
  const across = edge === 'right' ? pane.width : pane.height;
  return across > 0 ? size / across : null;
}
