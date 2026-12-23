import { capoOf } from './chords';
import { sheetFacts } from './chordSheetText';
import { gigSong } from './setlist';
import type { SetlistGig, Song } from './types';

/**
 * The performance view: the chord sheet large, scrolling by itself at a pace that can be set or fitted
 * to how long the song runs, with the screen kept on. Each song keeps its own pace.
 */

/** Text sizes to step through, as a multiple of the usual lyric size. */
export const PERFORM_SIZES = [1, 1.2, 1.4, 1.7, 2, 2.4];
export const DEFAULT_PERFORM_SIZE = 1.4;

/** The next size up (`by` 1) or down (-1) from `current`. */
export function nudgeSize(current: number, by: 1 | -1): number {
  const at = PERFORM_SIZES.findIndex((s) => s >= current - 1e-9);
  const i = at < 0 ? PERFORM_SIZES.length - 1 : at;
  return PERFORM_SIZES[Math.max(0, Math.min(PERFORM_SIZES.length - 1, i + by))];
}

/** Scroll speeds in points a second at the usual text size (`DEFAULT_PERFORM_SIZE`); 0 is off. */
export const SCROLL_SPEEDS = [0, 6, 10, 15, 21, 28, 36, 45, 60];

/** The next speed up or down from `current`, which may be a fitted one between steps. */
export function nudgeScroll(current: number, by: 1 | -1): number {
  if (by > 0) return SCROLL_SPEEDS.find((s) => s > current + 0.01) ?? SCROLL_SPEEDS[SCROLL_SPEEDS.length - 1];
  return [...SCROLL_SPEEDS].reverse().find((s) => s < current - 0.01) ?? 0;
}

/**
 * A scroll speed carried to the next song of a setlist as it's stepped through (a route parameter):
 * 0 (off) for anything that isn't a speed the view could have set, so a hand-edited link can't scroll
 * the sheet away.
 */
export function carriedScroll(raw: string | undefined): number {
  const speed = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(speed) && speed > 0 ? Math.min(speed, SCROLL_SPEEDS[SCROLL_SPEEDS.length - 1] * 4) : 0;
}

/** "Off", or how fast as a step out of the steps there are (a fitted speed reads as the step it's nearest). */
export function scrollLabel(speed: number): string {
  if (speed <= 0) return 'Off';
  let nearest = 1;
  for (let i = 1; i < SCROLL_SPEEDS.length; i++) {
    if (Math.abs(SCROLL_SPEEDS[i] - speed) < Math.abs(SCROLL_SPEEDS[nearest] - speed)) nearest = i;
  }
  return `${nearest} of ${SCROLL_SPEEDS.length - 1}`;
}

/** How many points a second `speed` moves text of `size`: the same lines go by however large they're set. */
export function pointsASecond(speed: number, size: number): number {
  return (speed * size) / DEFAULT_PERFORM_SIZE;
}

/** The speed that moves text of `size` this many points a second. */
export function speedOfPoints(points: number, size: number): number {
  return (points * DEFAULT_PERFORM_SIZE) / size;
}

/**
 * Keeps the scroll speed with the song, for the next time it's played. `updatedAt` stays as it is: playing a
 * set isn't working on its songs, and would otherwise put them all at the top of the song list.
 */
export function setScrollSpeed(song: Song, speed: number): Song {
  const kept = Math.max(0, Math.round(speed * 100) / 100);
  return kept === song.scrollSpeed ? song : { ...song, scrollSpeed: kept };
}

/** How soon after a page turn another press is taken as the same one: a held pedal repeats, and mustn't run through the set. */
export const TURN_GUARD_MS = 600;

/**
 * What a pedal press (or Page Down and Page Up) does: most of a screen on or back, or the song after or before
 * once there's nothing more to show that way. `blank` is the empty room under the last line, which isn't worth a
 * press. `since` is how long ago the last press was.
 */
export function pageTurn(m: { offset: number; view: number; content: number; blank: number; since: number }, by: 1 | -1): number | 'next' | 'previous' | null {
  const end = Math.max(0, m.content - m.view);
  const done = by > 0 ? m.offset >= Math.max(0, end - m.blank) - 1 : m.offset <= 1;
  if (done) return m.since < TURN_GUARD_MS ? null : by > 0 ? 'next' : 'previous';
  return Math.max(0, Math.min(end, m.offset + by * m.view * 0.8));
}

/** What the song is played in, for the line over the words: its key, capo, tuning and tempo, with what a setlist changes marked. */
export function playedFacts(song: Song, gig: SetlistGig): { text: string; changed: boolean }[] {
  const played = gigSong(song, gig);
  const facts = sheetFacts({ ...played, kind: undefined });
  const noCapo = gig.capo === 0 && capoOf(song.capo) > 0;
  if (noCapo) facts.splice(played.key.trim() ? 1 : 0, 0, 'No capo');
  return facts.map((text) => ({ text, changed: (!!gig.key && text === `Key of ${gig.key}`) || (gig.capo !== undefined && (text === `Capo ${gig.capo}` || text === 'No capo')) }));
}

/**
 * The speed that brings the last line into view as `seconds` of song go by, starting from the top with
 * the first `lead` of them spent before scrolling starts (an intro). Null when everything already fits,
 * or there's no length to fit to.
 */
export function fitScroll(contentHeight: number, viewHeight: number, seconds: number, lead = 0): number | null {
  const distance = contentHeight - viewHeight;
  const time = seconds - lead;
  if (distance <= 0 || !(time > 0)) return null;
  return distance / time;
}
