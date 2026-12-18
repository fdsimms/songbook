import { keyLineKey, keySpelling, keyTonic, letteredSections, parseLine, transposeChord } from './chords';
import { lyricsAt } from './follow';
import type { Song } from './types';

/**
 * Key changes inside a song: a line of the lyrics, "{key: A}", puts the song in that key from there on (a
 * last chorus lifted a step, a bridge in the relative major). The song's own key (`Song.key`) is the key
 * before the first one. What follows the key (the chord buttons, transposing, the numbers view, and the
 * recording tools' starting key) asks here for the key at a line, or at a time through the timeline
 * section a lyric heading is linked to (src/core/follow.ts).
 */

/** The text of a key change line. */
export function keyChangeLine(key: string): string {
  return `{key: ${key.trim()}}`;
}

/** Every key change in the lyrics, by its line number, in order. */
export function keyChanges(lyrics: string): { index: number; key: string }[] {
  return lyrics.split('\n').flatMap((raw, index) => {
    const key = keyLineKey(raw);
    return key ? [{ index, key }] : [];
  });
}

/** Whether the lyrics change key anywhere. */
export function hasKeyChanges(lyrics: string): boolean {
  return lyrics.split('\n').some((raw) => keyLineKey(raw) !== null);
}

/** The key in force on each line of the lyrics: the song's key until a change, then that change's, the change's own line included. */
export function lineKeys(lyrics: string, songKey: string): string[] {
  let key = songKey;
  return lyrics.split('\n').map((raw) => (key = keyLineKey(raw) ?? key));
}

/** The key in force at line `index`. */
export function keyAtLine(lyrics: string, songKey: string, index: number): string {
  return lineKeys(lyrics, songKey)[Math.max(0, index)] ?? songKey;
}

/** The key in force where the cursor (a character position in the lyrics) is. */
export function keyAtCursor(lyrics: string, songKey: string, cursor: number): string {
  const line = lyrics.slice(0, Math.max(0, Math.min(lyrics.length, cursor))).split('\n').length - 1;
  return keyAtLine(lyrics, songKey, line);
}

/**
 * The key at timeline time `t`, through the section there and the lyric heading linked to it: the key
 * its first sung line is in. So a change just under the heading, or anywhere above it, is the section's
 * key, and one part way through a section starts with the next. The song's key where no heading is
 * linked to the section.
 */
export function keyAtTime(song: Pick<Song, 'key' | 'lyrics' | 'sections'>, t: number): string {
  if (!hasKeyChanges(song.lyrics)) return song.key;
  const block = lyricsAt(song, t);
  return block ? sectionKey(song.lyrics, song.key, block.heading) : song.key;
}

/**
 * The key a section starts in, for the heading on line `heading`: the key in force once any key changes
 * right under the heading have been read, which is the key its first sung line is in.
 */
export function sectionKey(lyrics: string, songKey: string, heading: number): string {
  const lines = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  let at = heading;
  while (at + 1 < lines.length && ['blank', 'key'].includes(parseLine(lines[at + 1], lettered).kind)) at++;
  return keyAtLine(lyrics, songKey, at);
}

/**
 * A chord of line `index` as it's played where its section is repeated under a bare heading that starts
 * in `toKey`: moved by the steps between the key it was written in (`keys`, from `lineKeys`) and that one,
 * spelled the way `toKey` is. The chord itself where the two keys are the same.
 */
export function chordUnder(chord: string, keys: readonly string[], index: number, toKey: string): string {
  const from = keyTonic(keys[index] ?? '');
  const to = keyTonic(toKey);
  if (from === null || to === null || from === to) return chord;
  return transposeChord(chord, (((to - from) % 12) + 12) % 12, keySpelling(toKey));
}

/**
 * What the recording tools say in a song that changes key: each takes one key for a whole take, set to the
 * song's own key to start with, so it's said rather than left to be found out by ear.
 */
export const PITCH_ONE_KEY = "This song changes key. Pitch correction uses one key for the whole take, so pick All twelve where the key changes.";
export const HARMONY_ONE_KEY = 'This song changes key. The harmony uses one key for the whole take.';

/** Whether a line of the lyrics is a key change, for the places that skip what isn't sung. */
export function isKeyLine(raw: string, lettered = letteredSections(raw)): boolean {
  return parseLine(raw, lettered).kind === 'key';
}

/**
 * Puts a key change into the lyrics at the cursor, on a line of its own, as `insertSection` does a
 * heading, and returns the cursor at the start of the line below it.
 */
export function insertKeyChange(lyrics: string, cursor: number, key: string): { lyrics: string; cursor: number } {
  const at = Math.max(0, Math.min(lyrics.length, cursor));
  const before = at > 0 && lyrics[at - 1] !== '\n' ? '\n' : '';
  const line = keyChangeLine(key);
  const endsLine = at >= lyrics.length || lyrics[at] === '\n';
  const rest = lyrics.slice(at);
  const tail = endsLine && at < lyrics.length ? rest.slice(1) : rest;
  return { lyrics: lyrics.slice(0, at) + before + line + '\n' + tail, cursor: at + before.length + line.length + 1 };
}
