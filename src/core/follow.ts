import { letteredSections, parseLine } from './chords';
import type { Section, Song } from './types';

/**
 * Lyrics that follow playback. A heading in the lyrics ("[Chorus]") is linked to the section of the
 * same name on the Layers timeline, so while the song plays (or a layer records, or a section loops)
 * the lyrics show which part is going, and tapping a heading plays from its section.
 *
 * Names are matched loosely: case and spacing don't matter, and a number on either side ("Verse 2")
 * picks which of several it means. When the timeline plays a part more often than the lyrics write it
 * out (the chorus written once, sung three times), every one of them shows the same lyrics.
 */

/** One heading and the lines under it: `heading` is its line's index, `end` the index after its last line. */
export interface LyricBlock {
  name: string;
  heading: number;
  end: number;
}

/** Every section heading in the lyrics, in order, with the lines up to the next heading. */
export function lyricBlocks(lyrics: string): LyricBlock[] {
  const lines = lyrics.split('\n');
  const blocks: LyricBlock[] = [];
  const lettered = letteredSections(lyrics);
  lines.forEach((raw, i) => {
    const line = parseLine(raw, lettered);
    if (line.kind !== 'section') return;
    if (blocks.length > 0) blocks[blocks.length - 1].end = i;
    blocks.push({ name: line.name, heading: i, end: lines.length });
  });
  return blocks;
}

/**
 * A name as it's compared: lowercase, single spaces, no trailing colon, and no count of how many times
 * it's played ("Chorus x2", "Chorus (x2)", "Chorus 2x" are all "chorus"), which says how often to play
 * it, not which section it is.
 */
export function normal(name: string): string {
  return name
    .toLowerCase()
    .replace(/[:.]+$/, '')
    .replace(/(?:\s+\(?|\()\s*(?:[x×]\s*\d+|\d+\s*[x×])\s*\)?$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A name as it's compared, with its number off: "Verse 2" and "verse" are both "verse". */
export function withoutNumber(name: string): string {
  return split(name).base;
}

/** "Verse 2" is the verse numbered 2; "Chorus" has no number. */
function split(name: string): { base: string; n: number | null } {
  const m = /^(.*?)\s*(\d+)$/.exec(normal(name));
  return m && m[1] ? { base: m[1], n: Number(m[2]) } : { base: normal(name), n: null };
}

/**
 * Which lyric block each timeline section shows, by section id (a section with none is left out).
 * An exact name wins: the second "Chorus" on the timeline is the second [Chorus] in the lyrics, or the
 * last one when there are fewer. Otherwise the name without its number: "Verse 2" is [Verse 2], or
 * else the second verse of any name; a plain "Verse" counts along the verses.
 */
export function linkSections(sections: readonly Section[], blocks: readonly LyricBlock[]): Map<string, number> {
  const links = new Map<string, number>();
  const ordered = [...sections].sort((a, b) => a.start - b.start);
  const seenExact = new Map<string, number>();
  const seenBase = new Map<string, number>();
  for (const section of ordered) {
    const name = normal(section.name);
    const { base, n } = split(section.name);
    const exactCount = seenExact.get(name) ?? 0;
    const baseCount = seenBase.get(base) ?? 0;
    seenExact.set(name, exactCount + 1);
    seenBase.set(base, baseCount + 1);

    const exact = blocks.map((b, i) => ({ b, i })).filter(({ b }) => normal(b.name) === name);
    if (exact.length > 0) {
      links.set(section.id, exact[Math.min(exactCount, exact.length - 1)].i);
      continue;
    }
    const same = blocks.map((b, i) => ({ b, i })).filter(({ b }) => split(b.name).base === base);
    if (same.length === 0) continue;
    if (n !== null) {
      const numbered = same.find(({ b }) => split(b.name).n === n);
      links.set(section.id, (numbered ?? same[Math.max(0, Math.min(n - 1, same.length - 1))]).i);
      continue;
    }
    links.set(section.id, same[Math.min(baseCount, same.length - 1)].i);
  }
  return links;
}

/** The section playing at timeline time `t` (the latest to start, where two overlap), or null between sections. */
export function sectionAt(sections: readonly Section[], t: number): Section | null {
  let found: Section | null = null;
  for (const s of sections) if (t >= s.start && t < s.end && (!found || s.start >= found.start)) found = s;
  return found;
}

/** The lyric block to show at timeline time `t`, or null when the section there has no lyrics (or there's no section). */
export function lyricsAt(song: Pick<Song, 'sections' | 'lyrics'>, t: number): LyricBlock | null {
  const section = sectionAt(song.sections, t);
  if (!section) return null;
  const blocks = lyricBlocks(song.lyrics);
  const i = linkSections(song.sections, blocks).get(section.id);
  return i === undefined ? null : blocks[i];
}

/** For each lyric block (by index), the first timeline section that shows it: where tapping its heading plays from. */
export function blockSections(song: Pick<Song, 'sections' | 'lyrics'>, blocks: readonly LyricBlock[]): (Section | null)[] {
  const links = linkSections(song.sections, blocks);
  const out: (Section | null)[] = blocks.map(() => null);
  for (const s of [...song.sections].sort((a, b) => a.start - b.start)) {
    const i = links.get(s.id);
    if (i !== undefined && !out[i]) out[i] = s;
  }
  return out;
}
