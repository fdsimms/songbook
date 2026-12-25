import { letteredSections, parseLine } from './chords';
import { lyricBlocks, linkSections, sectionAt } from './follow';
import { chordUnder, lineKeys, sectionKey } from './keyChanges';
import { repeatsIn } from './repeats';
import { inOrder, maySing, SUNG_LEAST_SHARE } from './sungLine';
import { barOneOf, barSeconds } from './grid';
import { feltBeats } from './timeSignature';
import type { Section, Song } from './types';
import { normalizeWord, syllables } from './words';

/**
 * The song's words and chords over the timeline on the Tracks tab, each where it's sung, and the ball that
 * bounces along them (src/ui/song/WordsLane.tsx draws both).
 *
 * Where a word is sung comes from the words heard in the takes (`Take.words`, kept by Write down the words): each
 * lyric line is matched to every place enough of it was heard, and its words take those times. A line that wasn't
 * heard, in a section the lyrics have words for, is spread over the time around it instead. That's only roughly where
 * it goes, so its words are drawn in gray and the ball isn't shown over it: a ball that keeps the beat over words
 * nobody has heard looks like it's following them.
 */

export interface RowWord {
  text: string;
  /** Song time it starts and ends. */
  at: number;
  end: number;
  /** The chord that changes on it, as written, or null. Two changes on one word are joined by a space. */
  chord: string | null;
}

export interface RowLine {
  /** Its line in `song.lyrics`. */
  index: number;
  /** The key its chords are in, for showing them as numbers (`showChord`). */
  key: string;
  words: RowWord[];
  /** Whether its times come from hearing it; false when it's spread over its part of the song. */
  heard: boolean;
}

/** The pace a word is taken to have where nothing says: seconds a syllable, and the most a spread line uses of its room. */
const SYLLABLE_SECONDS = 0.28;
const SPREAD_SHARE = 0.82;
/** Less room than this between two heard lines and a line missing between them is left out rather than squeezed in. */
const LEAST_LINE_SECONDS = 0.8;

/** A lyric line to place: its words and their chords, before they have times. */
interface Lyric {
  index: number;
  key: string;
  words: { text: string; chord: string | null }[];
  said: string[];
}

/** A lyric line's words with the chord written at or in each. A chord after the last word (or on a line with no words) is a word of its own with no text. */
function wordsWithChords(raw: string, lettered: boolean, chordOf: (chord: string) => string): Lyric['words'] {
  const line = parseLine(raw, lettered);
  if (line.kind !== 'lyric') return [];
  const out: Lyric['words'] = [];
  let waiting: string[] = [];
  // Whether the last word is still going, so a chord inside it ("lo[G]ve") is on it and the rest of it isn't a new word.
  let open = false;
  for (const { chord, text } of line.segments) {
    if (chord !== null) {
      const last = out[out.length - 1];
      if (open && last && /^\S/.test(text)) last.chord = last.chord ? `${last.chord} ${chordOf(chord)}` : chordOf(chord);
      else waiting.push(chordOf(chord));
    }
    for (const part of text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s/.test(part)) {
        open = false;
        continue;
      }
      if (open) out[out.length - 1].text += part;
      else {
        out.push({ text: part, chord: waiting.length > 0 ? waiting.join(' ') : null });
        waiting = [];
      }
      open = true;
    }
  }
  if (waiting.length > 0) out.push({ text: '', chord: waiting.join(' ') });
  return out;
}

type Words = Pick<Song, 'lyrics' | 'key' | 'sections' | 'tracks' | 'takes'>;

/** The lines each section of the timeline sings, in the key that section is in, by section id: a repeated heading's are the ones it repeats. */
function linesBySection(song: Words): Map<string, Lyric[]> {
  const raw = song.lyrics.split('\n');
  const lettered = letteredSections(song.lyrics);
  const blocks = lyricBlocks(song.lyrics);
  const repeats = repeatsIn(song.lyrics);
  const keys = lineKeys(song.lyrics, song.key);
  const links = linkSections(song.sections, blocks);
  const out = new Map<string, Lyric[]>();
  for (const section of song.sections) {
    const block = blocks[links.get(section.id) ?? -1];
    if (!block) continue;
    const repeat = repeats.get(block.heading);
    const toKey = repeat ? sectionKey(song.lyrics, song.key, block.heading) : null;
    const lines = repeat ? repeat.lines : raw.map((_, i) => i).slice(block.heading + 1, block.end);
    out.set(
      section.id,
      lines.map((i) => lyricOf(raw[i], i, lettered, toKey ?? keys[i], (chord) => (toKey === null ? chord : chordUnder(chord, keys, i, toKey)))).filter((l) => l.words.length > 0),
    );
  }
  return out;
}

function lyricOf(raw: string, index: number, lettered: boolean, key: string, chordOf: (chord: string) => string): Lyric {
  const words = wordsWithChords(raw, lettered, chordOf);
  return { index, key, words, said: words.map((w) => normalizeWord(w.text)) };
}

/** A place enough of a line was heard: how much of it, and when each word that was heard was. */
interface Match {
  said: string;
  share: number;
  times: (number | null)[];
  from: number;
  to: number;
}

/** Every place the clips sing one of `lines` (each a line's words), best heard first, none of them over another: a double and a harmony sing the same line at the same time. */
function heardLines(song: Pick<Song, 'tracks' | 'takes'>, lines: readonly string[][]): Match[] {
  const found: Match[] = [];
  for (const track of song.tracks) {
    if (!maySing(track)) continue;
    for (const clip of track.clips) {
      const take = song.takes.find((t) => t.id === clip.takeId);
      const heard = (take?.words ?? [])
        .filter((w) => w.at >= clip.offset && w.at < clip.offset + clip.length)
        .map((w) => ({ said: normalizeWord(w.text), at: clip.start + w.at - clip.offset, end: clip.start + w.at - clip.offset + w.length }));
      if (heard.length === 0) continue;
      for (const said of lines) {
        const counted = said.filter((w) => w !== '').length;
        if (counted < 2) continue;
        for (let start = 0; start < heard.length; start++) {
          if (!said.includes(heard[start].said)) continue;
          const pairs = inOrder(said, heard.slice(start, start + said.length + 2).map((w) => w.said)).filter(([i]) => said[i] !== '');
          const share = pairs.length / counted;
          // Only a match that begins on this word: one that begins later is found from there.
          if (share < SUNG_LEAST_SHARE || pairs.length < 2 || pairs[0][1] !== 0) continue;
          const times: (number | null)[] = said.map(() => null);
          for (const [i, j] of pairs) times[i] = heard[start + j].at;
          const last = heard[start + pairs[pairs.length - 1][1]];
          found.push({ said: said.join(' '), share, times, from: heard[start].at, to: Math.max(last.end, last.at + 0.05) });
        }
      }
    }
  }
  found.sort((a, b) => b.share - a.share || a.from - b.from);
  const kept: Match[] = [];
  for (const m of found) if (kept.every((k) => m.to <= k.from + 0.05 || m.from >= k.to - 0.05)) kept.push(m);
  return kept.sort((a, b) => a.from - b.from);
}

const syllablesOf = (text: string) => (text ? syllables(text) : 1);

/** The words with times: the heard ones when they were heard, the rest spread between them by syllable, at a usual pace before the first and after the last. */
function timed(words: Lyric['words'], times: readonly (number | null)[], to: number): RowWord[] {
  const at = [...times];
  const first = at.findIndex((t) => t !== null);
  for (let i = first - 1; i >= 0; i--) at[i] = Math.max(0, at[i + 1]! - syllablesOf(words[i].text) * SYLLABLE_SECONDS);
  for (let i = first + 1; i < at.length; i++) {
    if (at[i] !== null) continue;
    const next = at.findIndex((t, k) => k > i && t !== null);
    const from = at[i - 1]!;
    if (next < 0) at[i] = from + syllablesOf(words[i - 1].text) * SYLLABLE_SECONDS;
    else {
      const between = words.slice(i - 1, next).map((w) => syllablesOf(w.text));
      at[i] = from + ((at[next]! - from) * between[0]) / between.reduce((a, b) => a + b, 0);
    }
  }
  return words.map((w, i) => ({ ...w, at: at[i]!, end: i + 1 < words.length ? at[i + 1]! : Math.max(to, at[i]! + 0.1) }));
}

/** The words spread over `from` to `to` by syllable, for a line nobody was heard singing. */
function spread(words: Lyric['words'], from: number, to: number): RowWord[] {
  const counts = words.map((w) => syllablesOf(w.text));
  const total = counts.reduce((a, b) => a + b, 0);
  const each = Math.min(((to - from) * SPREAD_SHARE) / total, SYLLABLE_SECONDS * 2);
  let at = from;
  return words.map((w, i) => {
    const start = at;
    at += counts[i] * each;
    return { ...w, at: start, end: at };
  });
}

/** Every line over the timeline, in time order. Empty when there are no words, or nothing says where they go: no section is named after a part of the lyrics and no take has been written down. */
export function wordsRow(song: Words): RowLine[] {
  const lettered = letteredSections(song.lyrics);
  const keys = lineKeys(song.lyrics, song.key);
  const written = song.lyrics.split('\n').map((raw, i) => lyricOf(raw, i, lettered, keys[i], (chord) => chord)).filter((l) => l.words.length > 0);
  if (written.length === 0) return [];
  const bySection = linesBySection(song);
  // The same words written twice are looked for once.
  const distinct = [...new Map(written.map((l) => [l.said.join(' '), l.said])).values()];
  const placed: RowLine[] = heardLines(song, distinct).map((m) => {
    const section = sectionAt(song.sections, m.from);
    const is = (l: Lyric) => l.said.join(' ') === m.said;
    // The line of the section it's sung in, for that section's chords and key, before the first with these words.
    const line = (section ? bySection.get(section.id)?.find(is) : undefined) ?? written.find(is)!;
    return { index: line.index, key: line.key, words: timed(line.words, m.times, m.to), heard: true };
  });
  const spreadOut: RowLine[] = [];
  for (const section of song.sections) for (const line of missing(section, bySection.get(section.id) ?? [], placed)) spreadOut.push(line);
  return [...placed, ...spreadOut].sort((a, b) => a.words[0].at - b.words[0].at);
}

/** A section's lines that weren't heard in it, spread between the ones that were, or over all of it when none was. */
function missing(section: Section, lines: readonly Lyric[], placed: readonly RowLine[]): RowLine[] {
  const inside = placed.filter((p) => endOf(p) > section.start && p.words[0].at < section.end);
  const out: RowLine[] = [];
  let from = section.start;
  let run: Lyric[] = [];
  const flush = (to: number) => {
    // Clear of anything heard in between, such as a line sung twice.
    for (const p of inside) if (p.words[0].at < to - 0.05 && endOf(p) > from) from = endOf(p);
    const each = (to - from) / Math.max(1, run.length);
    if (each >= LEAST_LINE_SECONDS) run.forEach((l, k) => out.push({ index: l.index, key: l.key, words: spread(l.words, from + k * each, from + (k + 1) * each), heard: false }));
    run = [];
  };
  for (const line of lines) {
    const heard = inside.find((p) => p.index === line.index && p.words[0].at >= from - 0.05);
    if (!heard) {
      run.push(line);
      continue;
    }
    if (run.length > 0) flush(heard.words[0].at);
    from = endOf(heard);
  }
  if (run.length > 0) flush(section.end);
  return out;
}

const endOf = (line: RowLine) => line.words[line.words.length - 1].end;

// ==== Drawing it ====

/** Some of a line's words drawn together from `x`, with the chord over the first of them. `width`: cut off there, since the next line starts. */
export interface RowRun {
  x: number;
  text: string;
  chord: string | null;
  width?: number;
  /** Whether its line was heard (`RowLine.heard`); one that wasn't is drawn in gray. */
  heard: boolean;
}

/** The least room worth starting a run in, in pixels. */
const LEAST_RUN = 18;

/**
 * The lines drawn along the timeline at `pps` pixels a second. A word goes where it's sung when there's room, and
 * otherwise right after the word before it, so zoomed out a line reads as a line that starts where it's sung. A chord
 * stays over its word. A line that would run into the next is cut off there. `textWidth` and `chordWidth` say about
 * how wide a string is drawn.
 */
export function rowRuns(lines: readonly RowLine[], pps: number, chordText: (chord: string, key: string) => string, textWidth: (s: string) => number, chordWidth: (s: string) => number): RowRun[] {
  const out: RowRun[] = [];
  const space = textWidth(' ');
  // The room between one line's last word and the next line's first.
  const between = 3 * space;
  lines.forEach((line, n) => {
    const limit = n + 1 < lines.length ? lines[n + 1].words[0].at * pps - between : Infinity;
    let free = -Infinity;
    let chordFree = -Infinity;
    let run: RowRun | null = null;
    for (const w of line.words) {
      const shown = w.chord === null ? null : w.chord.split(' ').map((c) => chordText(c, line.key)).join(' ');
      const wanted = Math.round(w.at * pps);
      const x: number = Math.max(wanted, free === -Infinity ? wanted : free + space, shown === null ? -Infinity : chordFree + space);
      if (x > limit - LEAST_RUN) {
        // No room for any more of it: the run before says so by being cut off with an ellipsis.
        if (run && w.text) {
          run.text += ` ${w.text}`;
          run.width = Math.max(LEAST_RUN, limit - run.x);
        }
        break;
      }
      const width = textWidth(w.text);
      if (run && shown === null && free > -Infinity && x <= free + space + 0.5) run.text += ` ${w.text}`;
      else out.push((run = { x, text: w.text, chord: shown, heard: line.heard }));
      free = x + width;
      if (shown !== null) chordFree = x + chordWidth(shown);
      if (free > limit) {
        run.width = limit - run.x;
        break;
      }
    }
  });
  return out;
}

// ==== The ball ====

/** The shortest time between two bounces on the beat, so fast music doesn't make it buzz. */
const LEAST_BOUNCE = 0.3;
/** A bounce takes this long at most. With longer to go the ball waits where it landed. */
export const LONGEST_BOUNCE = 0.9;

type Meter = Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>;

/** The time between two bounces on the beat: a felt beat, or in fast music every few of them that share the bar evenly. 0 without a tempo. */
function bounceSeconds(song: Meter): number {
  if (!song.bpm || song.bpm <= 0) return 0;
  const beat = 60 / song.bpm;
  const per = Math.max(1, song.beatsPerBar);
  const felt = feltBeats(song);
  let every = felt;
  while (every < per && (every * beat < LEAST_BOUNCE || per % every !== 0)) every += felt;
  return every * beat;
}

/** The beats the ball bounces on between `from` and `to`. */
function bounceBeats(song: Meter, from: number, to: number): number[] {
  const step = bounceSeconds(song);
  if (step === 0) return [];
  const one = barOneOf(song);
  const out: number[] = [];
  for (let n = Math.ceil((from - one) / step - 1e-6); one + n * step <= to + 1e-6; n++) out.push(one + n * step);
  return out;
}

/** The ball: when it's there, and when it lands while it is. */
export interface Ball {
  /** The parts of the song it's shown over, in order: heard lines, from the bounce that leads into the first word to the end of the last. */
  parts: { from: number; to: number }[];
  /** When it lands, in song time and in order. */
  stops: number[];
}

/** Two heard lines further apart than this have the ball leave between them, where there's no tempo to measure a bar by. */
const APART_SECONDS = 2;

/**
 * The ball over `lines`. It's only shown over lines that were heard: it comes in a beat before the first word, so the
 * word can be seen coming, lands on each word and on the beat between them, and leaves after the last one. It stays
 * between two heard lines less than a bar apart, unless a line that wasn't heard is between them.
 */
export function ballOf(song: Meter, lines: readonly RowLine[]): Ball {
  const apart = barSeconds(song) || APART_SECONDS;
  const sung: { from: number; to: number; words: number[] }[] = [];
  lines.forEach((line, i) => {
    if (!line.heard) return;
    const words = line.words.filter((w) => w.text).map((w) => w.at);
    const last = sung[sung.length - 1];
    if (last && lines[i - 1].heard && words[0] - last.to < apart) {
      last.to = endOf(line);
      last.words.push(...words);
    } else sung.push({ from: words[0], to: endOf(line), words });
  });
  const lead = bounceSeconds(song) || LONGEST_BOUNCE;
  // Never back over the part before it, which a slow beat can reach.
  const parts = sung.map((p, i) => ({ from: Math.max(p.from - lead, i > 0 ? sung[i - 1].to : -Infinity), to: p.to }));
  return { parts, stops: sung.flatMap((p, i) => [parts[i].from, ...stopsIn(song, p.words, p.to)]) };
}

/** When the ball lands from the first of `words` to `to`: on each word, and on the beat wherever there are none. */
function stopsIn(song: Meter, words: readonly number[], to: number): number[] {
  const step = bounceSeconds(song);
  // A beat with a word near it is that word's.
  const clear = (t: number, i: number) => (i === 0 || t - words[i - 1] > 0.6 * step) && (i === words.length || words[i] - t > 0.4 * step);
  let i = 0;
  const between = bounceBeats(song, words[0], to).filter((t) => {
    while (i < words.length && words[i] < t) i++;
    // And one inside a line as it's sung waits for the next word, unless that's a long way off.
    const singing = i > 0 && i < words.length && words[i] - words[i - 1] < 1.6 * step;
    return clear(t, i) && !singing;
  });
  return [...words, ...between].sort((a, b) => a - b).filter((t, k, all) => k === 0 || t - all[k - 1] > 0.04);
}

/** How long the ball takes to fade in before one of its parts, and out after it. */
const FADE_IN = 0.15;
const FADE_OUT = 0.2;

/** How much of the ball shows at `t`: 1 over its parts, 0 away from them. */
export function ballShown(parts: Ball['parts'], t: number): number {
  return parts.reduce((most, { from, to }) => Math.max(most, Math.min(1, (t - from + FADE_IN) / FADE_IN, (to + FADE_OUT - t) / FADE_OUT)), 0);
}

/** How high the ball is at `t`: 0 where it lands, up to 1 at the top of a bounce, less in a short one. `stops` are `Ball.stops`. */
export function ballLift(stops: readonly number[], t: number): number {
  // The first stop after `t`, by halves: it's asked for on every frame.
  let lo = 0;
  let hi = stops.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (stops[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0 || lo === stops.length) return 0;
  const next = stops[lo];
  const from = Math.max(stops[lo - 1], next - LONGEST_BOUNCE);
  if (t <= from) return 0;
  const u = (t - from) / (next - from);
  return 4 * u * (1 - u) * Math.min(1, 0.35 + (next - from) / 0.7);
}
