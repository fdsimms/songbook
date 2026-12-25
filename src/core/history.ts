import { mergeSong } from './merge';
import { recordingIds } from './stretchedTakes';
import type { Song, Track } from './types';

/**
 * Undo and redo for edits to a song: moving, trimming or splitting a clip, a track's level, typing
 * lyrics, a section's edges. Each step keeps the song before and after the edit.
 *
 * Undoing doesn't put the whole song back to `before`: that would also throw away whatever happened
 * since (a take recorded, a change the other device saved, a later edit already undone). It reverses
 * only what the step changed, with the same three-way merge a save uses (src/core/merge.ts): `after`
 * is the base, `before` is "ours", and the song as it is now is "theirs", so the fields and items the
 * step changed go back and everything else stays as it is now. Redo is the same the other way round.
 *
 * Takes never become steps (useSong's `history: false`): a take's file is on disk, and undo taking the take
 * out of the list would leave the recording behind as a stray. Where a recording landed on the timeline is a
 * step of its own after its take is added (src/core/landing.ts), so Undo takes it off the track and leaves it
 * in Takes.
 */

export interface Step {
  before: Song;
  after: Song;
  /** What the edit touched (`touches`), so a run of the same edit is one step. */
  touches: string;
  /** When the edit was made (ms), for running edits together. */
  at: number;
  /** The gesture that made it (several faders moved by several fingers): edits of one gesture are one step. */
  group?: number;
}

export interface History {
  undo: Step[];
  redo: Step[];
}

export const EMPTY_HISTORY: History = { undo: [], redo: [] };

/** Edits to the same thing this close together are one step: typing a line, nudging a clip. */
export const RUN_TOGETHER_MS = 1500;
const MOST_STEPS = 100;

const LISTS = ['takes', 'tracks', 'sections', 'alternates', 'drafts', 'rhymeOverrides', 'sureness', 'recall', 'deletedTakes', 'workOn'] as const;

/**
 * What an edit changed, as a short key: the song's own fields that differ, and for its lists the ids
 * of the items that differ ("lyrics", "tracks:abc"). Two edits with the same key are the same kind of
 * edit to the same thing.
 */
export function touches(before: Song, after: Song): string {
  const out: string[] = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof Song>;
  for (const key of keys) {
    if (key === 'updatedAt') continue;
    if ((LISTS as readonly string[]).includes(key)) {
      const a = (before[key] ?? []) as { id: string }[];
      const b = (after[key] ?? []) as { id: string }[];
      const byId = new Map(a.map((x) => [x.id, JSON.stringify(x)]));
      const ids = new Set<string>();
      for (const x of b) if (byId.get(x.id) !== JSON.stringify(x)) ids.add(x.id);
      for (const x of a) if (!b.some((y) => y.id === x.id)) ids.add(x.id);
      for (const id of [...ids].sort()) out.push(`${key}:${id}`);
    } else if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      out.push(key);
    }
  }
  return out.sort().join(' ');
}

/** Adds an edit. A new edit clears what could be redone. */
export function recordEdit(h: History, before: Song, after: Song, at: number, group?: number | null): History {
  const key = touches(before, after);
  if (!key) return h;
  const last = h.undo[h.undo.length - 1];
  // Fingers on several faders: one gesture is one step, whatever each finger touched.
  if (last && group != null && last.group === group && last.after.updatedAt === before.updatedAt) {
    return { undo: [...h.undo.slice(0, -1), { ...last, after, touches: touches(last.before, after), at }], redo: [] };
  }
  // Typing more of the same line extends the step rather than adding one per letter.
  if (last && last.touches === key && at - last.at < RUN_TOGETHER_MS && last.after.updatedAt === before.updatedAt) {
    return { undo: [...h.undo.slice(0, -1), { ...last, after, at }], redo: [] };
  }
  return { undo: [...h.undo, { before, after, touches: key, at, ...(group != null ? { group } : {}) }].slice(-MOST_STEPS), redo: [] };
}

/** Reverses what going from `to` to `from` changed, applied to `current` (see the top of this file). */
export function reverse(from: Song, to: Song, current: Song, now: Date): Song {
  return { ...mergeSong(from, to, current), updatedAt: now.toISOString() };
}

/** Undoes the latest step. Null when there's nothing to undo. */
export function undo(h: History, current: Song, now: Date): { history: History; song: Song } | null {
  const step = h.undo[h.undo.length - 1];
  if (!step) return null;
  const song = reverse(step.after, step.before, current, now);
  return { song, history: { undo: h.undo.slice(0, -1), redo: [...h.redo, { ...step, at: 0 }] } };
}

/** Redoes the step undone last. Null when there's nothing to redo. */
export function redo(h: History, current: Song, now: Date): { history: History; song: Song } | null {
  const step = h.redo[h.redo.length - 1];
  if (!step) return null;
  const song = reverse(step.before, step.after, current, now);
  // `at` 0 so an edit made straight after a redo never runs into it.
  return { song, history: { undo: [...h.undo, { ...step, at: 0 }], redo: h.redo.slice(0, -1) } };
}

const FIELD_NAMES: Partial<Record<keyof Song, string>> = {
  title: 'the title',
  status: 'the status',
  key: 'the key',
  bpm: 'the tempo',
  capo: 'the capo',
  tuning: 'the tuning',
  lyrics: 'the lyrics',
  notes: 'the notes',
  tags: 'the tags',
  color: 'the color',
  beatsPerBar: 'the time signature',
  beatUnit: 'the time signature',
  grouping: 'the time signature',
  barOne: 'where bar 1 starts',
  dottedClick: 'the click',
  lyricsFont: 'the lyrics font',
  scrollSpeed: 'the scroll speed',
  songReverb: 'the song reverb',
  songEcho: 'the song echo',
  wholeMix: 'the whole mix',
  mixVersions: 'the mix versions',
  mixVersion: 'the mix versions',
};

const LIST_NAMES: Record<(typeof LISTS)[number], string> = {
  takes: 'a take',
  tracks: 'a track',
  sections: 'a section',
  alternates: 'a line version',
  drafts: 'a draft of the lyrics',
  rhymeOverrides: 'a rhyme',
  sureness: 'how sure a line is',
  recall: 'what you know of a line',
  deletedTakes: 'a deleted take',
  workOn: 'a to-work-on item',
};

/** What changed on one track, in words ("Moved a clip on Track 1"). */
function describeTrack(b: Track, a: Track): string {
  if (b.name !== a.name) return `Renamed ${b.name}`;
  if (JSON.stringify(b.clips) !== JSON.stringify(a.clips)) {
    if (a.clips.length > b.clips.length) return `Added a clip to ${a.name}`;
    if (a.clips.length < b.clips.length) return `Removed a clip from ${a.name}`;
    const moved = a.clips.some((c, i) => c.start !== b.clips[i].start);
    const cut = a.clips.some((c, i) => c.length !== b.clips[i].length || c.offset !== b.clips[i].offset);
    if (moved && !cut) return `Moved a clip on ${a.name}`;
    if (cut && !moved) return `Trimmed a clip on ${a.name}`;
    return `Changed a clip on ${a.name}`;
  }
  if (b.volume !== a.volume) return `Changed ${a.name} volume`;
  if (b.pan !== a.pan) return `Changed ${a.name} pan`;
  if (b.muted !== a.muted) return `${a.muted ? 'Muted' : 'Unmuted'} ${a.name}`;
  if (b.solo !== a.solo) return `${a.solo ? 'Soloed' : 'Unsoloed'} ${a.name}`;
  if (JSON.stringify([b.room, b.rooms]) !== JSON.stringify([a.room, a.rooms])) return `Changed ${a.name} Real room`;
  if (JSON.stringify(b.effects) !== JSON.stringify(a.effects)) return `Changed ${a.name} effects`;
  return `Changed ${a.name}`;
}

/**
 * "Moved a clip to Track 2", when the step carried clips from one track to another (src/core/clipToTrack.ts): it changes
 * both tracks, and the lines on them, and may add the one they went to, but it's one edit. Null for any other step.
 */
function describeCarried(before: Song, after: Song): string | null {
  const was = new Map(before.tracks.flatMap((t) => t.clips.map((c) => [c.id, t.id] as const)));
  const to = after.tracks.flatMap((t) => t.clips.filter((c) => was.has(c.id) && was.get(c.id) !== t.id).map(() => t.name));
  if (to.length === 0 || new Set(to).size > 1) return null;
  return `Moved ${to.length === 1 ? 'a clip' : `${to.length} clips`} to ${to[0]}`;
}

/**
 * "Stretched a clip on Vocal", when one now plays the same recording at another speed (src/core/stretch.ts). The sound made
 * for it comes and goes with it, which isn't an edit of its own.
 */
function describeStretched(before: Song, after: Song): string | null {
  const [was, is] = [recordingIds(before.takes), recordingIds(after.takes)];
  const old = new Map(before.tracks.flatMap((t) => t.clips.map((c) => [c.id, c.takeId] as const)));
  for (const t of after.tracks)
    for (const c of t.clips) {
      const from = old.get(c.id);
      if (from === undefined || from === c.takeId || was(from) !== is(c.takeId)) continue;
      return is(c.takeId) === c.takeId ? `Put a clip on ${t.name} back to its recorded speed` : `Stretched a clip on ${t.name}`;
    }
  return null;
}

/**
 * The edit a step made, as a short phrase for the toast that follows an undo or redo: "Moved a clip on
 * Track 1", "Changed the lyrics". One thing changed is named; several are counted ("3 changes").
 */
export function describeStep(before: Song, after: Song): string {
  const carried = describeCarried(before, after) ?? describeStretched(before, after);
  if (carried) return carried;
  const out: string[] = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof Song>;
  for (const key of keys) {
    if (key === 'updatedAt') continue;
    if ((LISTS as readonly string[]).includes(key)) {
      const list = key as (typeof LISTS)[number];
      const a = (before[list] ?? []) as { id: string; name?: string }[];
      const b = (after[list] ?? []) as { id: string; name?: string }[];
      const old = new Map(a.map((x) => [x.id, x]));
      for (const x of b) {
        const prev = old.get(x.id);
        if (!prev) out.push(list === 'tracks' || list === 'sections' ? `Added ${x.name ?? LIST_NAMES[list]}` : `Added ${LIST_NAMES[list]}`);
        else if (JSON.stringify(prev) !== JSON.stringify(x)) {
          out.push(list === 'tracks' ? describeTrack(prev as Track, x as Track) : `Changed ${x.name ?? LIST_NAMES[list]}`);
        }
      }
      for (const x of a) if (!b.some((y) => y.id === x.id)) out.push(`Removed ${list === 'tracks' || list === 'sections' ? (x.name ?? LIST_NAMES[list]) : LIST_NAMES[list]}`);
    } else if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      out.push(`Changed ${FIELD_NAMES[key] ?? 'the song details'}`);
    }
  }
  const unique = [...new Set(out)];
  if (unique.length === 0) return 'Changed the song';
  return unique.length === 1 ? unique[0] : `${unique.length} changes`;
}
