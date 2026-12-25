import { createContext, useContext } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';
import { contentMax, isRoomy, songLayout, tracksChrome, wideScale, type SongLayout, type TracksChrome } from '../core/layout';
import { mix } from '../core/songColor';

/**
 * The design tokens. Every color, size and gap comes from here, never a literal in a screen.
 *
 * White paper and ink, with color coming from the songs: each song has its own (src/core/songColor.ts),
 * which is the accent on its screens and its tile everywhere else. Outside a song the accent is ink.
 * Red is only for recording (and deleting). Each track is one solid color (`trackColors`), the brightest
 * thing on its screens, with dark ink (`onTrack`) on it. Yellow, light blue and green belong to what a
 * knob does (`pan`, `reverb`, `echo`), so no track is ever one of those (tests/trackColors.test.ts).
 */
const light = {
  bg: '#FFFFFF',
  surface: '#F7F5F1',
  fill: '#EFEBE5',
  /** What sits on top of `fill`: the picked choice in a segmented control. */
  raised: '#FFFFFF',
  ink: '#16130F',
  inkSoft: '#59524A',
  /** Dates, hints and placeholders. This and `inkSoft` keep a contrast of 4.5 on every background they sit on (tests/contrast.test.ts); the share extension has its own copy of `inkSoft`. */
  inkFaint: '#6E675F',
  border: '#E8E3DB',
  /** The panel docked under or beside the timeline (PanelDock.tsx). */
  pane: '#FFFFFF',
  /** The transport along the bottom of a song (LayerTransport.tsx). */
  player: '#F7F5F1',
  /** `fill` and `border` one step darker: a control with a trackpad or mouse pointer over it (`useHover`). */
  hover: '#E4DFD7',
  /** A faint wash over something with no fill of its own (a ghost button, a row) under the pointer. */
  hoverWash: 'rgba(22, 19, 15, 0.07)',
  /** What can be done: ink outside a song, the song's color inside one. */
  accent: '#16130F',
  onAccent: '#FFFFFF',
  /** A pale wash of the accent: behind something that's on (a toggle chip, a take's play button, the part playing). */
  accentSoft: '#EFEBE5',
  record: '#D9362B',
  onRecord: '#FFFFFF',
  /** A pale wash of the record red: behind the record button and a track that recording goes on. */
  recordSoft: '#FBE3DF',
  danger: '#B3261E',
  /** A track's M while it's muted: gray, so a muted track never reads as recording. */
  muted: '#6B645C',
  onMuted: '#FFFFFF',
  /** A track's S while it's soloed: yellow, the convention in other DAWs, and the same inside every song's color. */
  solo: '#E2A800',
  onSolo: '#16130F',
  chord: '#16130F',
  /** Where the song is. Ink, not red, so it doesn't read as recording and shows on every track's color. */
  playhead: '#16130F',
  /** Play and Pause in the transport: green in every song, beside the red Record. */
  play: '#3CC878',
  onPlay: '#06291A',
  /** What a knob, a slider or a line does, the same on every track whatever its color: left and right, the song reverb's send and the song echo's. Only those. */
  pan: '#8F7400',
  reverb: '#0A7F9C',
  echo: '#1F8548',
  /** The groove a fader's level or a knob's arc fills: deeper than `fill`, which a mixer strip is. */
  well: '#D8D2C8',
  /** A track's M, S and record buttons while off: a small key set into its header or strip, whether that's picked (`fill`) or not. */
  key: '#DFDAD1',
  /** What a fader is held by, on a track's color and on the well alike, and the edge that shows it on both. */
  cap: '#FFFFFF',
  capEdge: '#6B645C',
  /** What sits on a track's own color (its clip, tile or drum pad): nearly black in light and dark alike, since every track color is a light one. The same on a song's tile and card (SongTile.tsx). */
  onTrack: '#1C1420',
  /** A label's pill on one of those colors. */
  onTrackSoft: 'rgba(28, 20, 32, 0.12)',
  /** Over a drum pad's top half, which hits louder, and over the whole pad as it's hit. */
  padLoud: 'rgba(255, 255, 255, 0.28)',
  /** Where a recording went over full volume, among the dark bars of its clip. Red, which says so everywhere else, vanishes on the coral track. */
  onTrackHot: '#FFFFFF',
  /** A group's color: it only holds other tracks, so it has none of theirs. */
  group: '#BDB5C6',
  scrim: 'rgba(20, 16, 10, 0.4)',
  /** A switch that's on. */
  switchOn: '#C9501D',
  /** A switch that's off (its track), and the edge of a slider's thumb: the least that shows a control's shape, a contrast of 3 on what it sits on (tests/contrast.test.ts). */
  controlEdge: '#8C857B',
  /** A tab's strings and bar lines (TabLane.tsx): darker than `border` to be read along, fainter than the notes on them. */
  tabLine: '#CFC8BE',
  /** Piano keys (PlayKeys.tsx, the piano roll's keyboard): white keys, black keys and the C labels. Lighter white keys than black in dark too, as a piano's. */
  keyWhite: '#F7F5F1',
  keyBlack: '#16130F',
  keyLabel: '#6B645C',
  /** Someone else's recording being heard: the A/B button and its note while the reference plays, and its spectrum. Only that. */
  reference: '#3E7CB1',
  onReference: '#FFFFFF',
  /** How loud the mix is while the song plays (the transport's level bar, the mix meter). Not the song's color, so it doesn't read as the scrubber's progress. */
  level: '#2E9E5B',
  /** What sits on `onTrack` where that's a control on a track's color (an effect card's picked choice, a switch's thumb): white in light and dark alike. */
  onColor: '#FFFFFF',
};

const dark: typeof light = {
  bg: '#141216',
  surface: '#1E1B20',
  fill: '#2A262D',
  raised: '#4A4450',
  ink: '#F3EFEA',
  inkSoft: '#B4ACA5',
  inkFaint: '#958D96',
  border: '#2E2A32',
  pane: '#211E24',
  player: '#0D0B0E',
  hover: '#38333D',
  hoverWash: 'rgba(243, 239, 234, 0.09)',
  accent: '#F3EFEA',
  onAccent: '#141216',
  accentSoft: '#2A262D',
  record: '#FF5A4C',
  onRecord: '#1A0B09',
  recordSoft: '#3A1E1A',
  danger: '#FF7A6E',
  muted: '#8A828B',
  onMuted: '#141216',
  solo: '#F2C230',
  onSolo: '#141216',
  chord: '#F3EFEA',
  playhead: '#FFFFFF',
  play: '#49D17E',
  onPlay: '#06291A',
  pan: '#FFE95C',
  reverb: '#5FE0F0',
  echo: '#4FDB86',
  well: '#0B090C',
  key: '#121014',
  cap: '#FFFFFF',
  capEdge: '#FFFFFF',
  onTrack: '#1C1420',
  onTrackSoft: 'rgba(28, 20, 32, 0.12)',
  padLoud: 'rgba(255, 255, 255, 0.28)',
  onTrackHot: '#FFFFFF',
  group: '#BDB5C6',
  scrim: 'rgba(0, 0, 0, 0.6)',
  switchOn: '#C9501D',
  controlEdge: '#7F7787',
  tabLine: '#4F4855',
  keyWhite: '#D9D3CB',
  keyBlack: '#141216',
  keyLabel: '#4A4450',
  reference: '#6FA3D2',
  onReference: '#0E1A24',
  level: '#4CC585',
  onColor: '#FFFFFF',
};

export type Colors = typeof light;

/** Inside a docked panel. In dark the panel is lifted off `bg`, so what sits on it is lifted as far. */
export const PaneContext = createContext(false);
const darkPane: Partial<Colors> = { inkFaint: '#A39BA4', controlEdge: '#8B8393', surface: '#2B272E', fill: '#38333C', border: '#39353C', hover: '#443E49', raised: '#514C56' };

/** Light or dark as chosen in Settings; null follows the phone (set by `AppearanceScope`, src/ui/AppFont.tsx). */
export const SchemeContext = createContext<'light' | 'dark' | null>(null);
/** What colors the accent: a song (src/core/songColor.ts), or inside a track's settings that track (src/ui/song/TrackAccent.tsx). `key` is the color's name, no two the same. */
export type AccentColor = { key: string; light: string; dark: string };
/** The song whose screen this is, which colors the accent (the song screen, the performance view). */
export const SongColorContext = createContext<AccentColor | null>(null);

export function useIsDark(): boolean {
  const chosen = useContext(SchemeContext);
  const phone = useColorScheme();
  return (chosen ?? phone) === 'dark';
}

/** The palette with the song's color as the accent: the light color on a light screen, its lighter version on a dark one. */
export function songPalette(base: Colors, color: AccentColor, isDark: boolean): Colors {
  const accent = isDark ? color.dark : color.light;
  return {
    ...base,
    accent,
    onAccent: isDark ? base.bg : '#FFFFFF',
    accentSoft: mix(color.light, base.bg, isDark ? 0.22 : 0.1),
    chord: accent,
    switchOn: color.light,
  };
}

const songCache = new Map<string, Colors>();

export function useColors(): Colors {
  const isDark = useIsDark();
  const song = useContext(SongColorContext);
  const base = isDark ? dark : light;
  const lifted = useContext(PaneContext) && isDark;
  if (!song && !lifted) return base;
  const key = `${song?.key}:${isDark}:${lifted}`;
  let colors = songCache.get(key);
  if (!colors) {
    colors = song ? songPalette(base, song, isDark) : base;
    if (lifted) colors = { ...colors, ...darkPane };
    songCache.set(key, colors);
  }
  return colors;
}

/**
 * Behind the selections a text box can't show itself (the other matches ⌘D picked), drawn over it: the accent,
 * see-through, the way the box draws its own selection in `selectionColor` accent. Every accent is a #RRGGBB.
 */
export const selectionWash = (c: Colors) => `${c.accent}47`;

/** One color per rhyme group in a song's scheme, repeating after five (src/core/rhymeScheme.ts): light and dark. */
export const rhymeColors = {
  light: ['#B8650F', '#2D6296', '#3C8A37', '#A5388A', '#8C7A00'],
  dark: ['#E8A04A', '#6FA3D2', '#8FCB8A', '#D58BC0', '#E5D36B'],
};

/**
 * Track colors in the order tracks are added, repeating after six (src/ui/song/trackColor.ts picks one): orange, violet,
 * pink, blue, coral, orchid, so two tracks next to each other are always far apart. `block` is the solid color of a clip, a
 * tile or a fader's level, the same in light and dark. `line` is for thin marks straight on the page (a note, a dot, a
 * letter), which on a light screen need a darker version to show.
 */
export const trackColors = {
  block: ['#FFA647', '#A285FF', '#FFA3C4', '#6AA0FF', '#FF7059', '#EE8BFF'],
  line: {
    light: ['#B05C00', '#6A45E0', '#C93A73', '#2465D6', '#CF3A22', '#A630C0'],
    dark: ['#FFA647', '#A285FF', '#FFA3C4', '#6AA0FF', '#FF7059', '#EE8BFF'],
  },
};

/** How much of a block's color is in its pale version, on a light and a dark screen. */
const PALE = { light: 0.24, dark: 0.2 };
/** How much more of it is in what sits on the pale version. */
const WASH = 0.14;
/** A pale version of a track's or a song's block, mixed into the page: a take no track plays (src/ui/song/TakeBlock.tsx). Page ink goes on it (`ink`, `inkSoft`), not `onTrack`. */
export const paleBlock = (block: string, c: Colors, isDark: boolean): string => mix(block, c.bg, isDark ? PALE.dark : PALE.light);

/**
 * The seven steps of a scale, 1 first, in ear training: a chord has its root's, and a flat one its number's, as an
 * outline (src/core/earStairs.ts `numberOf`). They're the tracks' six and a gray for 7, in an order where no two next
 * to each other look alike. `block` and `line` are for the same jobs as a track's.
 */
export const numberColors = {
  block: ['#FFA647', '#EE8BFF', '#6AA0FF', '#FFA3C4', '#A285FF', '#FF7059', '#AFB9CB'],
  line: {
    light: ['#B05C00', '#A630C0', '#2465D6', '#C93A73', '#6A45E0', '#CF3A22', '#4A5568'],
    dark: ['#FFA647', '#EE8BFF', '#6AA0FF', '#FFA3C4', '#A285FF', '#FF7059', '#AFB9CB'],
  },
};

/** The accent as text on a song's own pale block (a chord over a lyric): deepened a little on a light screen, where the accent alone is too light to read there. */
export const paleAccent = (c: Colors, isDark: boolean): string => (isDark ? c.accent : mix(c.accent, c.ink, PALE_ACCENT));
const PALE_ACCENT = 0.8;

/** One step deeper than `paleBlock`: a pill or a round button on it. */
export const paleWash = (block: string, c: Colors, isDark: boolean): string => mix(block, c.bg, (isDark ? PALE.dark : PALE.light) + WASH);

/** The bars over the timeline that name a section (src/core/sectionColor.ts picks one, the same for every Chorus): pale, so the clips under them stay brighter, and none of the knobs' three. Ink on them is `onTrack`. */
export const sectionColors = ['#FFD3B0', '#D9CCFF', '#FFC9D8', '#CBD9FF', '#E9DCD0', '#F3C8F7'];

/** `xsm` and `smd` are the half steps for tight places (between an icon and its label, inside a pill or a row's edge); `xxs` is between two lines of one thing (a title and its subtitle) or inside a segmented track. */
export const space = { xxs: 2, xs: 4, xsm: 6, sm: 8, smd: 10, md: 12, lg: 16, xl: 24, xxl: 32 };
/** `xxs` for a mark a few points across (a meter's bar, a clip's edge), `xs` for a badge or a key; a circle is half its own size, not a token. */
export const radius = { xxs: 3, xs: 6, sm: 8, md: 12, lg: 18, pill: 999 };
/** `micro` is for labels packed onto the timeline (a lane's letters, the ruler); `numeral` is a reading meant to be seen from the music stand (the tuner's note, ear training's answer); `clock` is the transport's time. */
/**
 * `lead` is a row's title (a song in the list), `callout` a row's second line and a pill's label, `caption` a badge and the
 * small facts under a row. Between them they follow iOS's own text sizes (17, 15, 13), which the screens had written as
 * `body + 1`, `small + 1` and `tiny + 1`.
 */
export const size = { numeral: 56, display: 40, title: 28, clock: 22, heading: 19, lead: 17, body: 16, callout: 15, small: 14, caption: 13, tiny: 12, micro: 11 };
export const weight = { regular: '400', medium: '500', semibold: '600', bold: '700' } as const;
/** Letter spacing: `display` pulls a big title together, `title` a smaller one, `caps` opens up small capitals. */
export const tracking = { display: -0.8, title: -0.5, caps: 0.6 };

/**
 * Shadows, only on what floats over the screen: `knob` under a small raised part (a segmented control's picked choice, a
 * slider's thumb), `float` under what stays up over the page (a menu, a floating panel, a message at the bottom), `lift`
 * under what a finger is carrying (a track, a line, a section being dragged).
 */
export const shadow = {
  knob: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  float: { shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  lift: { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
} as const;

/**
 * How faded a control is while a finger is on it, and while it can't be used, and how far a filled button or card
 * shrinks under a press (`squeeze`). One of each, so every control answers alike.
 */
export const dim = { pressed: 0.6, disabled: 0.4, squeeze: 0.97 };

/** Line widths: `line` around a box, `ring` around what's picked or has the cursor (a focused field, a selected clip). */
export const stroke = { line: 1, ring: 2 };

/** Lyrics are set a little larger, for reading off the page while playing. */
export const lyricSize = 18;
/** The words on a page with nothing else on it: Focus writing and writing without stopping. */
export const pageSize = lyricSize + 2;

/** Monospaced digits for times, so a running clock doesn't jiggle. */
export const tabular = { fontVariant: ['tabular-nums' as const] };

/** How the song screen is laid out for this window (src/core/layout.ts). */
export function useSongLayout(): SongLayout {
  const { width, height } = useWindowDimensions();
  return songLayout(width, height);
}

/** What the Tracks tab spends on its own controls in this window (src/core/layout.ts). */
export function useTracksChrome(): TracksChrome {
  const { width, height } = useWindowDimensions();
  return tracksChrome(width, height);
}

/** Whether this window is roomy (an iPad, a Mac window): larger text, wider columns, grids (src/core/layout.ts). */
export function useRoomy(): boolean {
  const { width, height } = useWindowDimensions();
  return isRoomy(width, height);
}

/** The multiplier a roomy window puts on buttons and tiles, as `AppearanceScope` does on text: 1 on a phone. */
export function useWideScale(): number {
  const { width, height } = useWindowDimensions();
  return wideScale(width, height);
}

/** The widest a screen's content grows: `base` on a phone, wider in a roomy window to match its larger text. */
export function useContentMax(base: number): number {
  const { width, height } = useWindowDimensions();
  return contentMax(base, width, height);
}
