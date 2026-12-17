import { newId } from './id';
import { STRINGS, cellOf, clampFret, noteText, notesInBar, slotsPerBar, slotSeconds, startAt, stringAtRow, stringLetters, tuningOf } from './tab';
import type { Song, TabNote, TabTechnique, Track } from './types';

/**
 * A tab as plain text, the way tab is shared: one line a string with the highest on top and a column a
 * slot (`asciiBars`, which the MCP's get_tab reads out), and the other way, text pasted from somewhere
 * else read back into notes (`parseAsciiTab`). Text has no tempo, so a pasted tab is put on the song's
 * grid bar by bar: a bar's width is spread over its slots, and what can't be placed is counted, never
 * dropped quietly.
 */

/** A slot's width in the text: a two-digit fret and a technique letter fit, and a dash after it. */
const CELL = 4;

export interface AsciiBar {
  /** From 1, as the screens number bars. */
  bar: number;
  /** The six lines, highest string first, each starting with the string's letter. */
  lines: string[];
}

/** The tab as bars of text, from bar 1 (or the first pickup bar with a note) to the last bar with a note; none for a track with no notes. */
export function asciiBars(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'tracks' | 'tuning'>, track: Pick<Track, 'tab'>): AsciiBar[] {
  const tab = track.tab;
  if (!tab || tab.notes.length === 0 || slotSeconds(song) === 0) return [];
  const per = slotsPerBar(song);
  const letters = stringLetters(tuningOf(song));
  const bars = tab.notes.map((n) => cellOf(song, n.start).bar);
  const last = Math.max(...bars) + 1;
  const out: AsciiBar[] = [];
  // From a pickup bar before bar 1 when one has notes (shown as bar 0, -1...).
  for (let bar = Math.min(0, ...bars); bar < last; bar++) {
    const here = notesInBar(tab, song, bar);
    const lines = Array.from({ length: STRINGS }, (_, row) => {
      const string = stringAtRow(row);
      let text = '';
      for (let slot = 0; slot < per; slot++) {
        const note = here.find((n) => n.string === string && cellOf(song, n.start).slot === slot);
        text += note ? noteText(note).padStart(CELL - 1, '-') + '-' : '-'.repeat(CELL);
      }
      return `${letters[string]}|${text}|`;
    });
    out.push({ bar: bar + 1, lines });
  }
  return out;
}

// ==== Reading pasted text ====

export interface ParsedTab {
  notes: TabNote[];
  /** Groups of lines that weren't six strings (a bass or ukulele tab): left out. */
  skippedSystems: number;
  /** Notes with no free slot in their bar: left out. */
  crowded: number;
  /** How many bars the pasted tab covers. */
  bars: number;
}

/** What a line of tab looks like: an optional string letter, then dashes, digits, bar lines and technique marks. */
const TAB_LINE = /^\s*(?:[A-Ga-g][#b]?\s*)?[|:]?[-0-9|hpbrs/\\~^xX().*\s]{4,}$/;
const MARK: Record<string, TabTechnique> = { h: 'hammer', p: 'pull', b: 'bend', '/': 'slide', '\\': 'slide' };

interface Event {
  col: number;
  string: number;
  fret: number;
  muted: boolean;
  technique?: TabTechnique;
}

/** The notes on one line of a system, by the column each begins in. */
function eventsOf(line: string, string: number): Event[] {
  const out: Event[] = [];
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (/\d/.test(ch)) {
      let j = i;
      while (j < line.length && /\d/.test(line[j])) j++;
      const mark = MARK[line[j] ?? ''];
      out.push({ col: i, string, fret: clampFret(Number(line.slice(i, j))), muted: false, ...(mark ? { technique: mark } : {}) });
      i = mark ? j : j - 1;
    } else if (ch === 'x' || ch === 'X') {
      out.push({ col: i, string, fret: 0, muted: true });
    }
  }
  return out;
}

/** Whether `line` begins with a string letter, which isn't part of the notes. */
const bodyOf = (line: string): { body: string; offset: number } => {
  const m = /^(\s*[A-Ga-g][#b]?\s*)(?=[|:\-])/.exec(line);
  return m ? { body: line.slice(m[1].length), offset: m[1].length } : { body: line, offset: 0 };
};

/**
 * Notes from pasted tab, placed from `startBar` (0 is bar 1). Six lines together are one system, the top
 * line the highest string; a column of `|` on four or more of them ends a bar; a bar's width is spread over
 * the song's slots, so spacing in the text becomes timing. Without bar lines a system is read as one run, a
 * note to a slot. h, p, b and slides become techniques and x a deadened note.
 */
export function parseAsciiTab(text: string, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, startBar: number, now: Date): ParsedTab {
  const result: ParsedTab = { notes: [], skippedSystems: 0, crowded: 0, bars: 0 };
  if (slotSeconds(song) === 0) return result;
  const per = slotsPerBar(song);
  const lines = text.split(/\r?\n/);
  // Runs of lines that look like tab, split by anything that doesn't.
  const systems: string[][] = [];
  let run: string[] = [];
  for (const line of lines) {
    if (line.includes('-') && TAB_LINE.test(line)) run.push(line);
    else {
      if (run.length > 0) systems.push(run);
      run = [];
    }
  }
  if (run.length > 0) systems.push(run);

  let bar = startBar;
  const taken = new Set<string>();
  for (const system of systems) {
    if (system.length !== STRINGS) {
      result.skippedSystems++;
      continue;
    }
    const bodies = system.map(bodyOf);
    // Columns are counted from the line's start so letters of different widths still line up.
    const width = Math.max(...system.map((l) => l.length));
    const padded = system.map((l) => l.padEnd(width));
    const rows = bodies.map((b, i) => ({ string: stringAtRow(i), line: padded[i], from: b.offset }));
    const barCols: number[] = [];
    for (let col = 0; col < width; col++) if (rows.filter((r) => padded[rows.indexOf(r)][col] === '|').length >= 4) barCols.push(col);
    const start = Math.min(...rows.map((r) => r.from));
    // The columns a bar covers: between lines, or the whole system when it has none.
    const edges = [start, ...barCols, width];
    const spans: [number, number][] = [];
    for (let i = 0; i + 1 < edges.length; i++) if (edges[i + 1] - edges[i] > 1) spans.push([edges[i], edges[i + 1]]);
    const all = rows.flatMap((r) => eventsOf(r.line.slice(r.from).replace(/\|/g, '-'), r.string).map((e) => ({ ...e, col: e.col + r.from })));
    const noBarLines = barCols.length === 0;
    if (noBarLines) {
      // A note to a slot, in column order, and a new bar when one fills.
      const cols = [...new Set(all.map((e) => e.col))].sort((a, b) => a - b);
      const slotOf = new Map(cols.map((c, i) => [c, i]));
      for (const e of all) place(e, bar + Math.floor(slotOf.get(e.col)! / per), slotOf.get(e.col)! % per);
      bar += Math.max(1, Math.ceil(cols.length / per));
      continue;
    }
    for (const [a, b] of spans) {
      for (const e of all.filter((x) => x.col >= a && x.col < b)) place(e, bar, Math.min(per - 1, Math.round(((e.col - a) / (b - a)) * per)));
      bar++;
    }
  }
  result.bars = bar - startBar;
  return result;

  /** Puts a note in its slot, or in the next one that's free on its string; left out when the bar has none. */
  function place(e: Event, at: number, slot: number): void {
    for (let s = slot; s < per; s++) {
      const key = `${at}:${s}:${e.string}`;
      if (taken.has(key)) continue;
      taken.add(key);
      result.notes.push({ id: newId(now), start: startAt(song, at, s), string: e.string, fret: e.fret, ...(e.muted ? { muted: true as const } : {}), ...(e.technique ? { technique: e.technique } : {}) });
      return;
    }
    result.crowded++;
  }
}
