import { capoOf, letteredSections, parseLine } from './chords';
import { chordUnder, lineKeys, sectionKey } from './keyChanges';
import { sheetLines } from './repeats';
import { isStandardTuning, tuningLabel } from './tuning';
import type { Song } from './types';
import { tempoLabel } from './timeline';

/**
 * A song's chord sheet as a printable page (HTML for the system's print dialog, which also saves a
 * PDF): the title, the key, capo and tempo each on a line of their own, then the lyrics with each
 * chord over the word it falls on. A section isn't split across two pages when it can be helped. A repeated
 * section (a bare "[Chorus]", src/core/repeats.ts) is printed out in full.
 */

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** One lyric line: each word in a box with its chord, if any, above it, so the chord stays put as lines wrap. */
function lineHtml(raw: string, lettered: boolean, chordText: (chord: string, key: string) => string, key: string): string {
  const line = parseLine(raw, lettered);
  if (line.kind !== 'lyric') return '';
  const hasChords = line.segments.some((s) => s.chord);
  const pieces: string[] = [];
  for (const seg of line.segments) {
    const words = seg.text.match(/\S+\s*|\s+/g) ?? [''];
    words.forEach((w, n) => {
      const chord = n === 0 && seg.chord ? chordText(seg.chord, key) : '';
      const top = hasChords ? `<span class="c">${chord ? escape(chord) + ' ' : '&nbsp;'}</span>` : '';
      pieces.push(`<span class="w">${top}<span class="t">${escape(w) || '&nbsp;'}</span></span>`);
    });
  }
  return `<div class="line">${pieces.join('')}</div>`;
}

export function chordSheetHtml(song: Pick<Song, 'title' | 'key' | 'bpm' | 'beatsPerBar' | 'beatUnit' | 'capo' | 'tuning' | 'lyrics' | 'kind' | 'artist'>, chordText: (chord: string, key: string) => string = (c) => c): string {
  const facts = [
    song.kind === 'cover' && song.artist?.trim() ? song.artist.trim() : null,
    song.key.trim() ? `Key of ${song.key.trim()}` : null,
    capoOf(song.capo) > 0 ? `Capo ${capoOf(song.capo)}` : null,
    isStandardTuning(song.tuning) ? null : tuningLabel(song.tuning),
    song.bpm ? tempoLabel(song) : null,
  ].filter((f): f is string => !!f);

  const blocks: string[][] = [[]];
  const lettered = letteredSections(song.lyrics);
  const keys = lineKeys(song.lyrics, song.key);
  for (const { raw, index, under } of sheetLines(song.lyrics)) {
    const line = parseLine(raw, lettered);
    if (line.kind === 'key') {
      blocks[blocks.length - 1].push(`<div class="key">Key of ${escape(line.key)}</div>`);
    } else if (line.kind === 'section') {
      blocks.push([`<h2>${escape(line.name)}</h2>`]);
    } else if (line.kind === 'blank') {
      if (blocks[blocks.length - 1].length > 0) blocks.push([]);
    } else {
      const key = under !== null ? sectionKey(song.lyrics, song.key, under) : keys[index] ?? song.key;
      blocks[blocks.length - 1].push(lineHtml(raw, lettered, (chord, k) => chordText(under !== null ? chordUnder(chord, keys, index, key) : chord, k), key));
    }
  }
  const body = blocks
    .filter((b) => b.length > 0)
    .map((b) => `<section>${b.join('')}</section>`)
    .join('\n');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escape(song.title)}</title>
<style>
  @page { margin: 54px; }
  body { font-family: -apple-system, Helvetica, sans-serif; color: #1F1B16; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  .fact { font-size: 12px; color: #655D52; }
  .facts { margin-bottom: 18px; }
  section { break-inside: avoid; page-break-inside: avoid; margin-bottom: 14px; }
  h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; color: #655D52; margin: 0 0 4px; }
  .key { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #655D52; border-top: 1px solid #655D52; margin: 8px 0 4px; padding-top: 2px; }
  .line { display: flex; flex-wrap: wrap; align-items: flex-end; margin-bottom: 2px; }
  .w { display: inline-flex; flex-direction: column; white-space: pre; }
  .c { font-size: 11px; font-weight: 700; color: #2D5F8B; }
  .t { font-size: 14px; }
</style></head>
<body>
<h1>${escape(song.title)}</h1>
<div class="facts">${facts.map((f) => `<div class="fact">${escape(f)}</div>`).join('')}</div>
${body}
</body></html>
`;
}
