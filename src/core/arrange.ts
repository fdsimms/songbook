import { barIndexAt, barOneOf, barSeconds, barStart } from './grid';
import { isMadeTrack, madeClosed, madeCopied, madeOpened, playedClosed, playedOf, playedOpened } from './madeClips';
import { cutHole, PUNCH_FADE } from './punch';
import { sortTab } from './tab';
import { MIN_CLIP, setFade, splitClip } from './timeline';
import type { Clip, LinePoint, MixVersion, Note, Section, Song, TabNote, Track, TrackMix, ValueLine, VolumeLine } from './types';

/**
 * Arrangement edits: changing a song's structure on every track at once. Insert bars opens a gap at a
 * point, Delete bars takes a stretch out and closes it up, and a section is duplicated (a second
 * chorus) or moved with everything in it. Each is built from three moves on the whole song:
 * `openGap`, `closeGap` and `copyStretch`.
 *
 * What moves with the timeline: every clip (split where a gap opens or a stretch is cut, with a short
 * fade at each new edge so the cut doesn't click), a note track's notes, a track's tab, sections, every line (volume,
 * pan, the sends and the effects' amounts, in the track and in each mix version, so switching versions
 * keeps them in step) and the clips of deleted takes, so one brought back lands where it now belongs.
 * Comp lanes after the point move with their clips; a lane across it stays, since a recording can't be
 * cut in two. A take's marks and words are in its own time and follow its clips without being touched.
 *
 * A Drums track's clips and a note track's clips are windows onto a sound made from their beats and notes, which
 * is made again once those change (src/state/useDrums.ts, useNoteSound.ts): they move with the timeline and are
 * never cut (src/core/madeClips.ts `madeOpened`). A Drums track's beats are kept by section, so they follow the
 * sections.
 *
 * What doesn't: a reference track is someone else's song lined up with the mix, so it isn't cut or moved.
 */

/** The shortest stretch a section can be cut down to before it goes. */
const SHORTEST_SECTION = 0.05;

/**
 * How near a clip's or a section's edge has to be to a cut to count as on it. Times aren't rounded
 * (a clip's start and its offset have to keep moving together, or a loop's passes stop lining up in
 * Comp), so a section's edge and a clip made to fit it can differ by a rounding error; without this, a
 * cut there would leave a sliver and a fade where nothing was cut.
 */
const EDGE = 0.001;

/** Clips (or lanes) with an edge within `EDGE` of one of `points` moved onto it. */
function clipsSnapped<C extends Clip>(clips: readonly C[], points: readonly number[]): C[] {
  return clips.map((c) => {
    let { start, length } = c;
    for (const p of points) {
      if (Math.abs(start - p) < EDGE) {
        length += start - p;
        start = p;
      }
      if (Math.abs(start + length - p) < EDGE) length = p - start;
    }
    return start === c.start && length === c.length ? c : { ...c, start, length };
  });
}

/** The song with every clip, lane and section edge within `EDGE` of one of `points` moved onto it. */
function snapped(song: Song, points: readonly number[]): Song {
  const near = (t: number) => points.find((p) => Math.abs(t - p) < EDGE) ?? t;
  return {
    ...song,
    tracks: song.tracks.map((t) => (clipsMove(t) ? { ...t, clips: clipsSnapped(t.clips, points), ...(t.lanes ? { lanes: clipsSnapped(t.lanes, points) } : {}) } : t)),
    sections: song.sections.map((x) => ({ ...x, start: near(x.start), end: near(x.end) })),
  };
}

/** Whether the track's clips go with the timeline: not made from beats or notes, and not a reference. */
function clipsMove(track: Track): boolean {
  return !track.drums && !track.notes && !track.reference && !track.isGroup;
}

// ==== Lines ====

type Point = { at: number; value: number };

/** The line's value coming up to `t`: what it was before a jump there, where `valueAt` is what it jumps to. */
function valueBefore(points: readonly Point[], t: number): number {
  const i = points.findIndex((p) => p.at >= t);
  if (i < 0) return points[points.length - 1].value;
  return points[i].at === t || i === 0 ? points[i].value : valueAt(points, t);
}

/** The line's value at `t`, as the engine follows it (`lineValueAt`, `lineDbAt`): flat before the first point and after the last, and what a jump there goes to. */
function valueAt(points: readonly Point[], t: number): number {
  if (t < points[0].at) return points[0].value;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (t < b.at) {
      const a = points[i - 1];
      return a.value + ((b.value - a.value) * (t - a.at)) / (b.at - a.at);
    }
  }
  return points[points.length - 1].value;
}

/** Points with the ones that change nothing taken out: a repeat, the middle of a flat run, and the middle of three at one time. */
function simplified(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const q = { at: Math.max(0, Math.round(p.at * 100) / 100), value: p.value };
    const last = out[out.length - 1];
    if (last && last.at === q.at && last.value === q.value) continue;
    out.push(q);
  }
  return out.filter((p, i) => {
    const a = out[i - 1];
    const b = out[i + 1];
    if (!a || !b) return true;
    return !(a.value === p.value && b.value === p.value) && !(a.at === p.at && b.at === p.at);
  });
}

/** A line's points moved by `fn`, which takes and gives them as `{ at, value }`. */
function movedLine<L extends ValueLine | VolumeLine>(line: L | undefined, fn: (points: Point[]) => Point[]): L | undefined {
  if (!line || line.points.length === 0) return line;
  if ('db' in line.points[0]) {
    const points = fn((line as VolumeLine).points.map((p) => ({ at: p.at, value: p.db })));
    return { ...line, points: points.map((p) => ({ at: p.at, db: p.value })) } as L;
  }
  return { ...line, points: fn((line as ValueLine).points.map((p: LinePoint) => ({ ...p }))) } as L;
}

type Lines = Pick<Track, 'volumeLine' | 'panLine' | 'sendLine' | 'echoSendLine' | 'effectLines'>;

/** Every line of a track or a mix version's track, each moved by `fn`. */
function withLinesMoved<T extends Lines>(t: T, fn: (points: Point[]) => Point[]): T {
  const out = { ...t };
  if (t.volumeLine) out.volumeLine = movedLine(t.volumeLine, fn);
  if (t.panLine) out.panLine = movedLine(t.panLine, fn);
  if (t.sendLine) out.sendLine = movedLine(t.sendLine, fn);
  if (t.echoSendLine) out.echoSendLine = movedLine(t.echoSendLine, fn);
  if (t.effectLines) {
    const lines: NonNullable<Track['effectLines']> = {};
    for (const [kind, line] of Object.entries(t.effectLines) as [keyof NonNullable<Track['effectLines']>, ValueLine][]) lines[kind] = movedLine(line, fn);
    out.effectLines = lines;
  }
  return out;
}

/** The line with a gap at `at`: it holds its value there across the gap, and what was after comes after it. */
function linePointsOpened(at: number, seconds: number) {
  return (points: Point[]): Point[] => {
    if (at <= points[0].at) return points.map((p) => ({ ...p, at: p.at + seconds }));
    if (at >= points[points.length - 1].at) return points;
    const v = valueBefore(points, at);
    return simplified([...points.filter((p) => p.at < at), { at, value: v }, { at: at + seconds, value: v }, ...points.filter((p) => p.at >= at).map((p) => ({ ...p, at: p.at + seconds }))]);
  };
}

/** The line with `from` to `to` taken out: what was at `to` now starts at `from`, a jump where the two differed. */
function linePointsClosed(from: number, to: number) {
  return (points: Point[]): Point[] => {
    const seconds = to - from;
    if (to <= points[0].at) return points.map((p) => ({ ...p, at: p.at - seconds }));
    if (from >= points[points.length - 1].at) return points;
    return simplified([
      ...points.filter((p) => p.at < from),
      { at: from, value: valueBefore(points, from) },
      { at: from, value: valueAt(points, to) },
      ...points.filter((p) => p.at >= to).map((p) => ({ ...p, at: p.at - seconds })),
    ]);
  };
}

/** The line with what it does from `from` to `to` copied over `at` onward, for as long. */
function linePointsCopied(from: number, to: number, at: number) {
  return (points: Point[]): Point[] => {
    const seconds = to - from;
    const by = at - from;
    return simplified([
      ...points.filter((p) => p.at < at),
      // Held to its own value right up to the copy: the line would otherwise slope to the copy's first value from its last point before it.
      { at, value: valueBefore(points, at) },
      { at, value: valueAt(points, from) },
      ...points.filter((p) => p.at > from && p.at < to).map((p) => ({ ...p, at: p.at + by })),
      { at: at + seconds, value: valueBefore(points, to) },
      { at: at + seconds, value: valueAt(points, at + seconds) },
      ...points.filter((p) => p.at > at + seconds),
    ]);
  };
}

function versionsMoved(versions: MixVersion[] | undefined, fn: (points: Point[]) => Point[]): MixVersion[] | undefined {
  if (!versions) return versions;
  return versions.map((v) => {
    const tracks: Record<string, TrackMix> = {};
    for (const [id, mix] of Object.entries(v.tracks)) tracks[id] = withLinesMoved(mix, fn);
    return { ...v, tracks };
  });
}

// ==== Clips and notes ====

/** A clip with a short fade on the side that's now cut, so the cut doesn't click. */
const fadedAt = (clip: Clip, side: 'in' | 'out') => setFade(clip, side, PUNCH_FADE);

function clipsOpened(clips: readonly Clip[], at: number, seconds: number, newId: () => string): Clip[] {
  const out: Clip[] = [];
  for (const c of clips) {
    if (c.start >= at) out.push({ ...c, start: c.start + seconds });
    else if (c.start + c.length <= at) out.push(c);
    else {
      const parts = splitClip(c, at, newId());
      if (!parts) {
        // Too little on one side to keep as a clip: it stays whole on the side with more of it.
        out.push(at - c.start < MIN_CLIP ? { ...c, start: c.start + seconds } : c);
        continue;
      }
      out.push(fadedAt(parts[0], 'out'), fadedAt({ ...parts[1], start: parts[1].start + seconds }, 'in'));
    }
  }
  return out;
}

function clipsClosed(clips: readonly Clip[], from: number, to: number, newId: () => string): Clip[] {
  // What comes after the stretch moves back over it, a part cut at its end included: that reaches back half
  // a crossfade before `to` (`cutHole`), so it crossfades with what's before the stretch once closed up.
  const after = Math.max(from, to - PUNCH_FADE / 2) - 1e-9;
  return cutHole(clips, { start: from, end: to }, newId).map((c) => (c.start >= after ? { ...c, start: c.start - (to - from) } : c));
}

/** The pieces of the clips inside `from` to `to`, copied to start at `at`, with new ids and a fade at each cut. */
function clipsCopied(clips: readonly Clip[], from: number, to: number, at: number, newId: () => string): Clip[] {
  const out: Clip[] = [];
  for (const c of clips) {
    const start = Math.max(c.start, from);
    const end = Math.min(c.start + c.length, to);
    if (end - start < MIN_CLIP) continue;
    let piece: Clip = { ...c, id: newId(), start: start - from + at, offset: c.offset + (start - c.start), length: end - start };
    if (start > c.start) piece = fadedAt({ ...piece, fadeIn: 0 }, 'in');
    if (end < c.start + c.length) piece = fadedAt({ ...piece, fadeOut: 0 }, 'out');
    out.push(piece);
  }
  return out;
}

function notesOpened(notes: readonly Note[], at: number, seconds: number): Note[] {
  return notes.map((n) => (n.start >= at ? { ...n, start: n.start + seconds } : n));
}

function notesClosed(notes: readonly Note[], from: number, to: number): Note[] {
  const out: Note[] = [];
  for (const n of notes) {
    if (n.start >= to) out.push({ ...n, start: n.start - (to - from) });
    else if (n.start >= from) continue;
    else out.push(n.start + n.length > from ? { ...n, length: from - n.start } : n);
  }
  return out;
}

function notesCopied(notes: readonly Note[], from: number, to: number, at: number, newId: () => string): Note[] {
  const copies = notes.filter((n) => n.start >= from && n.start < to).map((n) => ({ ...n, id: newId(), start: n.start - from + at, length: Math.min(n.length, to - n.start) }));
  return [...notes, ...copies].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

// ==== Clips of made sounds ====

/** The takes with how far each made sound reaches moved by `fn` (`playedOf`), for a sound whose windows moved: it says which of them still reach the end once it's made again (`rebindMade`). */
function takesReaching(song: Song, fn: (played: number) => number): Song['takes'] {
  const reach = new Map<string, number>();
  for (const t of song.tracks) {
    const played = isMadeTrack(t) ? playedOf(song, t) : null;
    if (played !== null) for (const c of t.clips) reach.set(c.takeId, fn(played));
  }
  return reach.size === 0 ? song.takes : song.takes.map((t) => (reach.has(t.id) ? { ...t, played: reach.get(t.id)! } : t));
}

/** The track's made clips moved by `fn`, given how far their sound reaches. */
function madeMoved(song: Song, track: Track, fn: (clips: readonly Clip[], played: number) => Clip[]): Clip[] {
  const played = isMadeTrack(track) ? playedOf(song, track) : null;
  return played === null ? track.clips : fn(track.clips, played);
}

// ==== Tab ====

// A tab note is a moment with no length (src/core/tab.ts), so it moves, goes or is copied by where it starts.

function tabOpened(notes: readonly TabNote[], at: number, seconds: number): TabNote[] {
  return notes.map((n) => (n.start >= at ? { ...n, start: n.start + seconds } : n));
}

function tabClosed(notes: readonly TabNote[], from: number, to: number): TabNote[] {
  return notes.filter((n) => n.start < from || n.start >= to).map((n) => (n.start >= to ? { ...n, start: n.start - (to - from) } : n));
}

function tabCopied(notes: readonly TabNote[], from: number, to: number, at: number, newId: () => string): TabNote[] {
  return sortTab([...notes, ...notes.filter((n) => n.start >= from && n.start < to).map((n) => ({ ...n, id: newId(), start: n.start - from + at }))]);
}

// ==== Sections ====

function sectionsOpened(sections: readonly Section[], at: number, seconds: number): Section[] {
  return sections.map((s) => {
    if (s.start >= at) return { ...s, start: s.start + seconds, end: s.end + seconds };
    if (s.end > at) return { ...s, end: s.end + seconds };
    return s;
  });
}

function sectionsClosed(sections: readonly Section[], from: number, to: number): Section[] {
  const seconds = to - from;
  const out: Section[] = [];
  for (const s of sections) {
    const start = s.start >= to ? s.start - seconds : Math.min(s.start, from);
    const end = s.end >= to ? s.end - seconds : Math.min(s.end, from);
    if (end - start < SHORTEST_SECTION) continue;
    out.push({ ...s, start, end });
  }
  return out;
}

const byStart = (a: Section, b: Section) => a.start - b.start;

// ==== The three moves ====

/** The track as a gap of `seconds` opens at `at`. */
function trackOpened(song: Song, track: Track, at: number, seconds: number, newId: () => string): Track {
  const out = withLinesMoved(track, linePointsOpened(at, seconds));
  if (clipsMove(track)) {
    out.clips = clipsOpened(track.clips, at, seconds, newId);
    if (track.lanes) out.lanes = track.lanes.map((l) => (l.start >= at ? { ...l, start: l.start + seconds } : l));
  }
  if (isMadeTrack(track)) out.clips = madeMoved(song, track, (clips, played) => madeOpened(clips, played, at, seconds));
  if (track.notes) out.notes = { ...track.notes, notes: notesOpened(track.notes.notes, at, seconds) };
  if (track.tab) out.tab = { ...track.tab, notes: tabOpened(track.tab.notes, at, seconds) };
  return out;
}

/**
 * The song with `seconds` of silence opened at `at` on every track: what was there and after it now
 * starts `seconds` later. A clip across the point is split, and a section across it gets longer.
 */
export function openGap(given: Song, at: number, seconds: number, newId: () => string, now: Date): Song {
  if (seconds <= 0 || at < 0) return given;
  const song = snapped(given, [at]);
  const fn = linePointsOpened(at, seconds);
  return {
    ...song,
    takes: takesReaching(song, (played) => playedOpened(played, at, seconds)),
    tracks: song.tracks.map((t) => trackOpened(song, t, at, seconds, newId)),
    sections: sectionsOpened(song.sections, at, seconds),
    ...(song.mixVersions ? { mixVersions: versionsMoved(song.mixVersions, fn) } : {}),
    ...(song.deletedTakes ? { deletedTakes: song.deletedTakes.map((d) => ({ ...d, clips: d.clips.map((c) => (c.clip.start >= at ? { ...c, clip: { ...c.clip, start: c.clip.start + seconds } } : c)) })) } : {}),
    updatedAt: now.toISOString(),
  };
}

/**
 * The song with `from` to `to` taken out of every track and the gap closed, so what was at `to` now
 * starts at `from`. A clip across either edge is cut there, a section inside goes, and one across an
 * edge is cut short. A note that starts inside goes; one that rings into it stops at `from`. A tab note
 * inside goes.
 */
export function closeGap(given: Song, from: number, to: number, newId: () => string, now: Date): Song {
  if (to <= from || from < 0) return given;
  const song = snapped(given, [from, to]);
  const seconds = to - from;
  const fn = linePointsClosed(from, to);
  const sections = sectionsClosed(song.sections, from, to);
  const kept = new Set(sections.map((s) => s.id));
  return {
    ...song,
    takes: takesReaching(song, (played) => playedClosed(played, from, to)),
    tracks: song.tracks.map((t) => {
      const out = withLinesMoved(t, fn);
      if (isMadeTrack(t)) out.clips = madeMoved(song, t, (clips) => madeClosed(clips, from, to));
      if (clipsMove(t)) {
        out.clips = clipsClosed(t.clips, from, to, newId);
        if (t.lanes) out.lanes = t.lanes.filter((l) => l.start < from || l.start >= to || l.start + l.length > to).map((l) => (l.start >= to ? { ...l, start: l.start - seconds } : l));
      }
      if (t.notes) out.notes = { ...t.notes, notes: notesClosed(t.notes.notes, from, to) };
      if (t.tab) out.tab = { ...t.tab, notes: tabClosed(t.tab.notes, from, to) };
      // A section that went takes its beat with it.
      if (t.drums) out.drums = { ...t.drums, beats: Object.fromEntries(Object.entries(t.drums.beats).filter(([id]) => kept.has(id) || !song.sections.some((s) => s.id === id))) };
      return out;
    }),
    sections,
    ...(song.mixVersions ? { mixVersions: versionsMoved(song.mixVersions, fn) } : {}),
    ...(song.deletedTakes
      ? { deletedTakes: song.deletedTakes.map((d) => ({ ...d, clips: d.clips.map((c) => (c.clip.start >= to ? { ...c, clip: { ...c.clip, start: c.clip.start - seconds } } : c)) })) }
      : {}),
    updatedAt: now.toISOString(),
  };
}

/**
 * The song with what every track plays from `from` to `to` copied over `at` onward, for as long, as a
 * gap `openGap` made ready: clips and comp lanes cut to the stretch, a note track's notes and the tab notes that
 * start in it, and the lines. Sections inside it are copied too, each new one named by `rename` and given its Drums beat.
 * Nothing that was there is moved.
 */
function copyStretch(given: Song, from: number, to: number, at: number, newId: () => string, rename: (s: Section) => Pick<Section, 'id' | 'name'>, now: Date): Song {
  const song = snapped(given, [from, to]);
  const fn = linePointsCopied(from, to, at);
  const copies = song.sections.filter((s) => s.start >= from && s.end <= to).map((s) => ({ from: s.id, section: { ...s, ...rename(s), start: s.start - from + at, end: s.end - from + at } }));
  return {
    ...song,
    tracks: song.tracks.map((t) => {
      const out = withLinesMoved(t, fn);
      if (isMadeTrack(t)) out.clips = madeCopied(t.clips, from, to, at, newId);
      if (clipsMove(t)) {
        out.clips = [...t.clips, ...clipsCopied(t.clips, from, to, at, newId)].sort((a, b) => a.start - b.start);
        // The stretch of each lane that's in it, so the copy can be comped from the same recordings.
        if (t.lanes) out.lanes = [...t.lanes, ...clipsCopied(t.lanes, from, to, at, newId).map(({ fadeIn: _in, fadeOut: _out, ...lane }) => lane)];
      }
      if (t.notes) out.notes = { ...t.notes, notes: notesCopied(t.notes.notes, from, to, at, newId) };
      if (t.tab) out.tab = { ...t.tab, notes: tabCopied(t.tab.notes, from, to, at, newId) };
      if (t.drums) {
        const beats = { ...t.drums.beats };
        for (const c of copies) if (t.drums.beats[c.from]) beats[c.section.id] = t.drums.beats[c.from];
        out.drums = { ...t.drums, beats };
      }
      return out;
    }),
    sections: [...song.sections, ...copies.map((c) => c.section)].sort(byStart),
    ...(song.mixVersions ? { mixVersions: versionsMoved(song.mixVersions, fn) } : {}),
    updatedAt: now.toISOString(),
  };
}

// ==== What the screens offer ====

/** Where the bar `t` falls in starts, on the song's bars lined up with bar 1 (src/core/grid.ts), never before the song's start; `t` itself without a tempo. */
export function barStartAt(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, t: number): number {
  return barSeconds(song) > 0 ? Math.max(0, barStart(song, barIndexAt(song, t))) : Math.max(0, t);
}

/** How long `bars` bars are at the song's tempo; null without one. */
export function barsLength(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, bars: number): number | null {
  const bar = barSeconds(song);
  return bar > 0 ? bar * bars : null;
}

/** The number of the bar `t` is in, counted from 1 (bars before bar 1 are 0, -1...); null without a tempo. */
export function barNumberAt(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, t: number): number | null {
  return barSeconds(song) > 0 ? barIndexAt(song, Math.max(0, t)) + 1 : null;
}

/** What the Bars panel says Insert and Delete will do, for `bars` bars at bar `at`. */
export function barsHint(at: number, bars: number): string {
  const taken = bars === 1 ? `bar ${at}` : bars === 2 ? `bars ${at} and ${at + 1}` : `bars ${at} to ${at + bars - 1}`;
  const one = bars === 1;
  return `Insert puts ${one ? 'an empty bar' : 'empty bars'} in at the start of bar ${at}. Delete takes out ${taken}. Every track, section and line after ${one ? 'it' : 'them'} moves to match. Undo takes it back.`;
}

/** The song with `bars` empty bars put in at the start of the bar `at` is in. Unchanged without a tempo. */
export function insertBars(song: Song, at: number, bars: number, newId: () => string, now: Date): Song {
  const seconds = barsLength(song, bars);
  return seconds ? openGap(song, barStartAt(song, at), seconds, newId, now) : song;
}

/** The song with `bars` bars taken out from the start of the bar `at` is in, and the gap closed. Unchanged without a tempo. */
export function deleteBars(song: Song, at: number, bars: number, newId: () => string, now: Date): Song {
  const seconds = barsLength(song, bars);
  if (!seconds) return song;
  const first = barStart(song, barIndexAt(song, at));
  if (first >= 0) return closeGap(song, first, first + seconds, newId, now);
  // The first bar starts before the song does (a pickup with bar 1 moved later): only the part of it in the
  // song goes, so what follows moves up by less than whole bars, and bar 1 moves with it to stay on the music.
  const to = first + seconds;
  const closed = closeGap(song, 0, to, newId, now);
  const bar = barSeconds(song);
  const one = (((barOneOf(song) - to) % bar) + bar) % bar;
  const { barOne: _old, ...rest } = closed;
  return one > 1e-6 && bar - one > 1e-6 ? { ...rest, barOne: Math.round(one * 1000) / 1000 } : rest;
}

/** "Chorus" copied is "Chorus 2", then "Chorus 3", and a copy of "Chorus 2" is "Chorus 3". */
export function copyName(name: string, taken: readonly string[]): string {
  const base = name.replace(/\s+\d+$/, '') || name;
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  for (let n = 2; ; n++) if (!used.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

/** The song with a section played twice: a copy of it and all it holds right after it, and the rest moved along. */
export function duplicateSection(song: Song, sectionId: string, newId: () => string, now: Date): Song {
  const section = song.sections.find((s) => s.id === sectionId);
  if (!section) return song;
  const { start, end } = section;
  const opened = openGap(song, end, end - start, newId, now);
  return copyStretch(opened, start, end, end, newId, (s) => ({ id: newId(), name: s.id === sectionId ? copyName(s.name, song.sections.map((x) => x.name)) : s.name }), now);
}

/**
 * The song with a section and all it holds moved to start at `to` (a section's start, or the song's
 * end), the gap it left closed. Unchanged when `to` is inside it or right where it already is.
 */
export function moveSectionTo(song: Song, sectionId: string, to: number, newId: () => string, now: Date): Song {
  const section = song.sections.find((s) => s.id === sectionId);
  if (!section) return song;
  const { start, end } = section;
  const length = end - start;
  if (to > start && to < end) return song;
  if (to === start || to === end) return song;
  // The copy keeps the section's id and name, so it is the same section, moved.
  const same = (s: Section) => (s.id === sectionId ? { id: s.id, name: s.name } : { id: newId(), name: s.name });
  const opened = openGap(song, to, length, newId, now);
  // A gap opened before the section moves it along by its length.
  const [from, until] = to < start ? [start + length, end + length] : [start, end];
  const copied = copyStretch(opened, from, until, to, newId, same, now);
  // The copy shares the old one's id, so the old one is told apart by where it is.
  const withoutOld = { ...copied, sections: copied.sections.filter((s) => !(s.id === sectionId && Math.abs(s.start - from) < 0.001)) };
  const closed = closeGap(withoutOld, from, until, newId, now);
  return { ...closed, sections: closed.sections.sort(byStart) };
}

/** Where a section can be moved to: before each other section, and to the end, with what the choice says. */
export function moveTargets(song: Pick<Song, 'sections' | 'tracks'>, sectionId: string, songEnd: number): { at: number; title: string }[] {
  const section = song.sections.find((s) => s.id === sectionId);
  if (!section) return [];
  const others = song.sections.filter((s) => s.id !== sectionId && s.start !== section.end);
  const out = others.filter((s) => s.start < section.start || s.start >= section.end).map((s) => ({ at: s.start, title: `Before ${s.name}` }));
  const last = Math.max(songEnd, ...song.sections.map((s) => s.end));
  if (last > section.end) out.push({ at: last, title: 'At the end' });
  return out;
}

/**
 * Where a section dragged to start at `start` would land: the move target (`moveTargets`) nearest the
 * middle of the dragged section, or null while its middle is still over its own place, so letting go
 * there leaves the song alone.
 */
export function dropTarget(targets: { at: number; title: string }[], section: Pick<Section, 'start' | 'end'>, start: number): { at: number; title: string } | null {
  const middle = start + (section.end - section.start) / 2;
  if (middle > section.start && middle < section.end) return null;
  let best: { at: number; title: string } | null = null;
  for (const t of targets) if (!best || Math.abs(t.at - middle) < Math.abs(best.at - middle)) best = t;
  return best;
}
