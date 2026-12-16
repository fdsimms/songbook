import { CROSSFADE_SECONDS, GAP_SECONDS, type Between } from '../../core/albumMaster';

/** What goes between songs on an album, as the Mastering screen offers it and the album's row says it. */
export const BETWEEN_OPTIONS: { value: Between; label: string }[] = [
  { value: 'none', label: 'No gap' },
  { value: 'gap', label: `${GAP_SECONDS} seconds` },
  { value: 'crossfade', label: 'Crossfade' },
];

export const BETWEEN_HINT: Record<Between, string> = {
  none: 'Each song starts as soon as the last one ends.',
  gap: `${GAP_SECONDS} seconds of silence after each song, as on most albums. It's at the end of each song's file.`,
  crossfade: `Each song fades into the next over ${CROSSFADE_SECONDS} seconds. Each song's file ends with the start of the next, so play them in order.`,
};

/** The album's Mastering row: what goes between songs, in a few words. */
export const BETWEEN_SUMMARY: Record<Between, string> = {
  none: 'No gap between songs',
  gap: `${GAP_SECONDS} seconds between songs`,
  crossfade: 'Crossfade between songs',
};

/** Under the loudness choice, when there's a loudness to trim from. */
export const TRIM_HINT = 'A trim moves one song up or down from there, e.g. a quiet ballad a little under the rest.';
