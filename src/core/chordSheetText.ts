import { capoOf, letteredSections, parseLine, plainAccidentals, shapeOffset, transposeKey, transposeLyrics } from './chords';
import { isCover } from './cover';
import { chordUnder, lineKeys, sectionKey } from './keyChanges';
import { sheetLines } from './repeats';
import { feltTempo, tempoLabel } from './timeline';
import { beatUnitOf } from './timeSignature';
import { isStandardTuning, tuningLabel } from './tuning';
import type { Song } from './types';

/**
 * A song's words and chords as text to send to someone: laid out with each chord on the line over its word
 * (`lyricsText`), or as a ChordPro file for another chord sheet app (`chordProText`). A repeated section
 * (a bare "[Chorus]", src/core/repeats.ts) is written out in full in both, since other apps don't know it.
 * src/core/songText.ts reads either back in.
 */

type SheetSong = Pick<Song, 'title' | 'key' | 'bpm' | 'beatsPerBar' | 'beatUnit' | 'capo' | 'tuning' | 'lyrics' | 'kind' | 'artist'>;

/** What the song is played in, a line each: its artist if it's a cover, its key, capo, tuning and tempo. The printed sheet has the same. */
export function sheetFacts(song: Omit<SheetSong, 'title' | 'lyrics'>): string[] {
  return [
    isCover(song) && song.artist?.trim() ? song.artist.trim() : null,
    song.key.trim() ? `Key of ${song.key.trim()}` : null,
    capoOf(song.capo) > 0 ? `Capo ${capoOf(song.capo)}` : null,
    isStandardTuning(song.tuning) ? null : tuningLabel(song.tuning),
    song.bpm ? tempoLabel(song) : null,
  ].filter((f): f is string => !!f);
}

/** The lyrics as two lines: the chords, each starting over the letter it falls on, then the words. Words are spread apart where a chord is wider than what's under it. */
function overWords(raw: string, lettered: boolean, chord: (c: string) => string): string[] {
  const line = parseLine(raw, lettered);
  if (line.kind !== 'lyric') return [];
  if (!line.segments.some((s) => s.chord)) return [raw.trimEnd()];
  let top = '';
  let under = '';
  for (const seg of line.segments) {
    if (seg.chord) {
      const text = chord(seg.chord);
      // One space at least between two chords, so "G" and "C" never read as "GC".
      const at = Math.max(under.length, top ? top.length + 1 : 0);
      // Pushed along in the middle of a word, the gap is a hyphen's.
      if (at > under.length) under += (/\w$/.test(under) && /^\w/.test(seg.text) ? '-' : ' ').repeat(at - under.length);
      top = top.padEnd(at) + text;
    }
    under += seg.text;
  }
  return under.trim() ? [top.trimEnd(), under.trimEnd()] : [top.trimEnd()];
}

/** The song as plain text, chords on their own line over the words. `chordText` writes a chord the way the song's chord sheet shows it. */
export function lyricsText(song: SheetSong, chordText: (chord: string, key: string) => string): string {
  const lettered = letteredSections(song.lyrics);
  const keys = lineKeys(song.lyrics, song.key);
  const out: string[] = [song.title, ...sheetFacts(song), ''];
  for (const { raw, index, under } of sheetLines(song.lyrics)) {
    const line = parseLine(raw, lettered);
    if (line.kind === 'key') out.push(`Key of ${line.key}`);
    else if (line.kind === 'section') out.push(`[${line.name}]`);
    else if (line.kind === 'blank') out.push('');
    else {
      const key = under !== null ? sectionKey(song.lyrics, song.key, under) : keys[index] ?? song.key;
      out.push(...overWords(raw, lettered, (chord) => chordText(under !== null ? chordUnder(chord, keys, index, key) : chord, key)));
    }
  }
  return tidied(out);
}

/** Runs of blank lines down to one, none at the end, and one line break to finish. */
function tidied(lines: string[]): string {
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

const BLOCKS: [RegExp, string][] = [
  [/^verse\b/i, 'verse'],
  [/^chorus\b/i, 'chorus'],
  [/^bridge\b/i, 'bridge'],
];

/** A directive's value, on one line and with no brace to end it early. */
const value = (text: string) => text.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();

/**
 * The song as a ChordPro file (chordpro.org). Its chords are the shapes played with the capo on, as chord
 * sheets are written, where the song keeps the chords as they sound: a song in A with a capo on 2 is
 * written in G.
 */
export function chordProText(song: SheetSong): string {
  const down = -shapeOffset(song);
  const key = song.key.trim() ? transposeKey(song.key.trim(), down) : '';
  const lettered = letteredSections(song.lyrics);
  const keys = lineKeys(song.lyrics, song.key);
  const out: string[] = [`{title: ${value(song.title)}}`];
  if (isCover(song) && song.artist?.trim()) out.push(`{artist: ${value(song.artist)}}`);
  if (key) out.push(`{key: ${plainAccidentals(key)}}`);
  if (capoOf(song.capo) > 0) out.push(`{capo: ${capoOf(song.capo)}}`);
  // The tempo as it's felt, dotted quarters in 6/8, as a player reads it.
  if (song.bpm) out.push(`{tempo: ${feltTempo(song)}}`);
  out.push(`{time: ${song.beatsPerBar}/${beatUnitOf(song)}}`);
  if (!isStandardTuning(song.tuning)) out.push(`{comment: ${tuningLabel(song.tuning)}}`);
  out.push('');
  let open: string | null = null;
  const close = () => {
    if (!open) return;
    // The blank line before the next section goes after the end, not inside.
    while (out[out.length - 1] === '') out.pop();
    out.push(`{end_of_${open}}`, '');
    open = null;
  };
  const moved = (raw: string, near: string) => plainAccidentals(down === 0 ? raw : transposeLyrics(raw, down, transposeKey(song.key, down), song.lyrics, near));
  for (const { raw, index, under } of sheetLines(song.lyrics)) {
    const line = parseLine(raw, lettered);
    if (line.kind === 'section') {
      close();
      const block = BLOCKS.find(([is]) => is.test(line.name))?.[1];
      if (block) {
        open = block;
        out.push(`{start_of_${block}: ${value(line.name)}}`);
      } else out.push(`{comment: ${value(line.name)}}`);
    } else if (line.kind === 'key') out.push(`{key: ${plainAccidentals(transposeKey(line.key, down))}}`);
    else if (line.kind === 'blank') out.push('');
    else {
      const written = under === null ? raw : raw.replace(/\[([^\[\]\n]*)\]/g, (_, chord: string) => `[${chordUnder(chord, keys, index, sectionKey(song.lyrics, song.key, under))}]`);
      const text = moved(written, raw).trimEnd();
      // A line that starts with # is a remark in ChordPro, and wouldn't be shown.
      out.push(text.startsWith('#') ? ` ${text}` : text);
    }
  }
  close();
  return tidied(out);
}
