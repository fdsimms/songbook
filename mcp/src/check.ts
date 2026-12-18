import { orphanAlternates } from '../../src/core/alternates';
import { lineKeys } from '../../src/core/keyChanges';
import { DEGREES, chordNumber, keyMode, keyTonic, letteredSections, modeSteps, parseLine } from '../../src/core/chords';
import { surenessFor } from '../../src/core/sureness';
import type { Song } from '../../src/core/types';

/**
 * `check_song`: what looks inconsistent in a song's lyrics sheet. A finding names the kind and the
 * lines it is about and says what is off in terms of chords, counts and line numbers. It also lists the
 * lines the songwriter marked placeholder or unsure (src/core/sureness.ts), by line number. It never
 * carries replacement words: what to do about it is the songwriter's call.
 */

export interface Finding {
  kind: 'chord-spelling' | 'section-name' | 'near-repeat' | 'missing-chords' | 'outside-key' | 'stale-versions' | 'not-sure-yet';
  /** 1-based lines of the lyrics. Empty when it isn't about a line. */
  lines: number[];
  detail: string;
}

const MAJOR = new Set(['1', '2', '3', '4', '5', '6', '7']);
const MINOR = new Set(['1', '2', 'b3', '4', '5', 'b6', 'b7', '7']);
/** Longest line, in letters, that counts as a repeat worth comparing; shorter ones differ by a letter too easily. */
export const MIN_REPEAT = 15;

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}

const SHARP_OF: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
const sharpRoot = (root: string) => SHARP_OF[root] ?? root;

export function checkSong(song: Song): Finding[] {
  const out: Finding[] = [];
  const raw = song.lyrics.split('\n');
  const lettered = letteredSections(song.lyrics);
  const parsed = raw.map((line) => parseLine(line, lettered));

  // The same note written as a sharp in one place and a flat in another.
  const spellings = new Map<string, Map<string, number>>();
  parsed.forEach((line, i) => {
    if (line.kind !== 'lyric') return;
    for (const s of line.segments) {
      const root = /^[A-G][#b]?/.exec(s.chord ?? '')?.[0];
      if (!root || !/[#b]/.test(root)) continue;
      const pitch = sharpRoot(root);
      const seen = spellings.get(pitch) ?? new Map<string, number>();
      if (!seen.has(root)) seen.set(root, i + 1);
      spellings.set(pitch, seen);
    }
  });
  for (const seen of spellings.values()) {
    if (seen.size > 1) out.push({ kind: 'chord-spelling', lines: [...seen.values()], detail: `The same note is written as ${[...seen.keys()].join(' and ')}.` });
  }

  // "Chorus" in one place and "chorus" or "Chorus " in another.
  const names = new Map<string, Map<string, number>>();
  parsed.forEach((line, i) => {
    if (line.kind !== 'section') return;
    const key = line.name.toLowerCase().replace(/\s+/g, ' ');
    const seen = names.get(key) ?? new Map<string, number>();
    if (!seen.has(line.name)) seen.set(line.name, i + 1);
    names.set(key, seen);
  });
  for (const seen of names.values()) {
    if (seen.size > 1) out.push({ kind: 'section-name', lines: [...seen.values()], detail: `A section heading is written ${seen.size} ways: ${[...seen.keys()].map((n) => `"${n}"`).join(', ')}.` });
  }

  // Two lines a letter or two apart: a repeat with a typo in it, or on purpose.
  const words = parsed.map((line) =>
    line.kind === 'lyric'
      ? line.segments
          .map((s) => s.text)
          .join('')
          .toLowerCase()
          .replace(/[^\p{L}\p{N} ]/gu, '')
          .replace(/\s+/g, ' ')
          .trim()
      : '',
  );
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j < words.length; j++) {
      const a = words[i];
      const b = words[j];
      if (a.length < MIN_REPEAT || b.length < MIN_REPEAT || a === b || Math.abs(a.length - b.length) > 2) continue;
      const d = distance(a, b);
      if (d <= 2) out.push({ kind: 'near-repeat', lines: [i + 1, j + 1], detail: `These lines differ by ${d} ${d === 1 ? 'letter' : 'letters'}.` });
    }
  }

  // A line without chords between two lines that have them.
  const hasChord = parsed.map((line) => line.kind === 'lyric' && line.segments.some((s) => s.chord));
  parsed.forEach((line, i) => {
    if (line.kind !== 'lyric' || hasChord[i] || !words[i]) return;
    if (i > 0 && i < parsed.length - 1 && hasChord[i - 1] && hasChord[i + 1]) {
      out.push({ kind: 'missing-chords', lines: [i + 1], detail: 'This line has no chords and the lines above and below it do.' });
    }
  });

  // Chords that aren't in the key's scale, in the key each line is in (a key change in the lyrics moves it). Often on purpose, so only noted.
  const keys = lineKeys(song.lyrics, song.key);
  const outside = new Map<string, { chord: string; key: string; degree: string; line: number }>();
  parsed.forEach((line, i) => {
    const key = keys[i];
    const tonic = keyTonic(key);
    if (line.kind !== 'lyric' || tonic === null) return;
    // Major and minor as above; another mode (D dorian, G mixolydian) by its own seven notes.
    const mode = keyMode(key);
    const scale = mode === 'major' || mode === 'ionian' ? MAJOR : mode === 'minor' || mode === 'aeolian' ? MINOR : new Set(modeSteps(key).map((s) => DEGREES[s]));
    for (const s of line.segments) {
      if (!s.chord || outside.has(`${key}:${s.chord}`)) continue;
      const degree = /^b?\d/.exec(chordNumber(s.chord, tonic))?.[0];
      if (degree && !scale.has(degree)) outside.set(`${key}:${s.chord}`, { chord: s.chord, key, degree, line: i + 1 });
    }
  });
  for (const { chord, key, degree, line } of outside.values()) {
    out.push({ kind: 'outside-key', lines: [line], detail: `${chord} is the ${degree} of ${key}, which isn't in its scale.` });
  }

  // Lines the songwriter marked as still being worked on: where the work is, not what to write.
  for (const level of ['placeholder', 'unsure'] as const) {
    const lines = raw.flatMap((text, i) => (parsed[i].kind === 'lyric' && surenessFor(song, text) === level ? [i + 1] : []));
    if (lines.length > 0) out.push({ kind: 'not-sure-yet', lines, detail: `${lines.length === 1 ? '1 line is' : `${lines.length} lines are`} marked ${level}.` });
  }

  const stale = orphanAlternates(song).length;
  if (stale > 0) out.push({ kind: 'stale-versions', lines: [], detail: `${stale} saved other ${stale === 1 ? 'version' : 'versions'} of a line belong to a line that was edited away.` });

  return out;
}
