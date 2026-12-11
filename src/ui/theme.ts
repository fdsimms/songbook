import { useColorScheme, useWindowDimensions } from 'react-native';

/**
 * The design tokens. Every color, size and gap comes from here, never a literal in a screen.
 *
 * A songwriter's notebook: warm paper and ink, one blue for what you can do, and red only for
 * recording (and deleting). Waveforms take their track's color from `trackColors`.
 */
const light = {
  bg: '#F6F2EA',
  surface: '#FFFFFF',
  fill: '#ECE6DA',
  /** What sits on top of `fill`: the picked choice in a segmented control. */
  raised: '#FFFFFF',
  ink: '#1F1B16',
  inkSoft: '#655D52',
  inkFaint: '#9A9184',
  border: '#E2DACB',
  accent: '#2D5F8B',
  onAccent: '#FFFFFF',
  /** A pale wash of the accent: behind something that's on (a toggle chip, a take's play button, the part playing). */
  accentSoft: '#E1EAF2',
  record: '#D2382B',
  onRecord: '#FFFFFF',
  /** A pale wash of the record red: behind the record button and a track that recording goes on. */
  recordSoft: '#F7E0DC',
  danger: '#B3261E',
  chord: '#2D5F8B',
  playhead: '#D2382B',
  scrim: 'rgba(20, 16, 10, 0.4)',
};

const dark: typeof light = {
  bg: '#14120F',
  surface: '#1E1B17',
  fill: '#2A2620',
  raised: '#4A443A',
  ink: '#F3EEE6',
  inkSoft: '#BDB4A6',
  inkFaint: '#857C70',
  border: '#332E27',
  accent: '#7FB2E5',
  onAccent: '#0F1A24',
  accentSoft: '#1E2C3A',
  record: '#FF5A4C',
  onRecord: '#1A0B09',
  recordSoft: '#3A1E1A',
  danger: '#FF7A6E',
  chord: '#7FB2E5',
  playhead: '#FF5A4C',
  scrim: 'rgba(0, 0, 0, 0.6)',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

/** Track colors in order, for clip blocks and waveforms. */
export const trackColors = ['#3E7CB1', '#C0703C', '#4C9A6A', '#9A5BB0', '#B8A23A', '#C24E6A'];

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 18, pill: 999 };
export const size = { title: 28, heading: 19, body: 16, small: 14, tiny: 12 };
export const weight = { regular: '400', medium: '500', semibold: '600', bold: '700' } as const;

/** Lyrics are set a little larger, for reading off the page while playing. */
export const lyricSize = 18;

/** Monospaced digits for times, so a running clock doesn't jiggle. */
export const tabular = { fontVariant: ['tabular-nums' as const] };

/** From this window width (the Mac, an iPad), the song screen shows lyrics beside the recordings. */
export const WIDE_FROM = 860;

export function useIsWide(): boolean {
  return useWindowDimensions().width >= WIDE_FROM;
}
