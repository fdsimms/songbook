import type { HeardWord, NoteEdit, Song, StretchedFrom, Take, TakeMark, TakeNotes } from './types';

/**
 * Takes the app makes when a clip is stretched (src/core/stretch.ts): a part of a recording played slower or
 * faster at the same pitch, in a file of its own. The recording stays as it is, and the clip plays the
 * stretched take in its place.
 *
 * A stretched take is a made one (`Take.made`), so Takes doesn't list it, but it's still somebody playing or
 * singing: it can be cleaned, tuned and written down as notes like the recording it's from (`isPlayed`). Its
 * name, marks and heard words are the recording's, the times moved to where they're heard in it, and they follow
 * the recording's when those change (`withStretchedFollowing`).
 */

/** Whether a take is something played or sung: a recording, or one stretched from it. The app's own drums and notes aren't. */
export function isPlayed(take: Pick<Take, 'made' | 'stretched'>): boolean {
  return !take.made || !!take.stretched;
}

/** The recording a take is from: itself, or for a stretched one the recording it was stretched from. */
export function recordingId(take: Pick<Take, 'id' | 'stretched'>): string {
  return take.stretched?.takeId ?? take.id;
}

/** The recording behind each take id a clip or lane can name; an id the song has no take for comes back as it is. */
export function recordingIds(takes: readonly Pick<Take, 'id' | 'stretched'>[]): (takeId: string) => string {
  const from = new Map(takes.flatMap((t) => (t.stretched ? [[t.id, t.stretched.takeId] as const] : [])));
  return (takeId) => from.get(takeId) ?? takeId;
}

/** Every take stretched from a recording. */
export function stretchedFrom(takes: readonly Take[], takeId: string): Take[] {
  return takes.filter((t) => t.stretched?.takeId === takeId);
}

// ==== Times in the recording, and in the stretched take ====

/** Where a moment of the recording is heard in the stretched take. */
const heardAt = (from: StretchedFrom, at: number): number => (at - from.offset) / from.speed;

/** Where a moment of the stretched take is in the recording. */
export function recordedAt(from: StretchedFrom, at: number): number {
  return from.offset + at * from.speed;
}

const inPart = (from: StretchedFrom, at: number): boolean => at >= from.offset && at <= from.offset + from.length;

function marksIn(from: StretchedFrom, marks: readonly TakeMark[] | undefined): TakeMark[] {
  return (marks ?? []).filter((m) => inPart(from, m.at)).map((m) => ({ ...m, at: heardAt(from, m.at) }));
}

function wordsIn(from: StretchedFrom, words: readonly HeardWord[] | undefined): HeardWord[] {
  return (words ?? []).filter((w) => w.at >= from.offset && w.at < from.offset + from.length).map((w) => ({ ...w, at: heardAt(from, w.at), length: w.length / from.speed }));
}

/** The stretched take with the recording's name, marks and heard words, where they're heard in it. */
export function followingRecording(stretched: Take, recording: Pick<Take, 'name' | 'marks' | 'words'>): Take {
  const { marks: _marks, words: _words, ...rest } = stretched;
  if (!stretched.stretched) return stretched;
  const marks = marksIn(stretched.stretched, recording.marks);
  const words = wordsIn(stretched.stretched, recording.words);
  return { ...rest, name: recording.name, ...(marks.length > 0 ? { marks } : {}), ...(words.length > 0 ? { words } : {}) };
}

/** The takes with every one stretched from `takeId` following it again: called once its name, marks or words change. */
export function withStretchedFollowing(takes: Take[], takeId: string): Take[] {
  const recording = takes.find((t) => t.id === takeId);
  if (!recording || !takes.some((t) => t.stretched?.takeId === takeId)) return takes;
  return takes.map((t) => (t.stretched?.takeId === takeId ? followingRecording(t, recording) : t));
}

// ==== Notes changed by hand ====

/** Changed notes with their times moved by `at`, played `faster` times as fast. */
function notesMoved(notes: TakeNotes, at: (t: number) => number, faster: number): TakeNotes {
  const edit = (e: NoteEdit): NoteEdit => ({
    ...e,
    start: at(e.start),
    end: at(e.end),
    ...(e.move ? { move: e.move / faster } : {}),
    ...(e.lengthen ? { lengthen: e.lengthen / faster } : {}),
  });
  return { edits: notes.edits.map(edit), splits: notes.splits.map(at) };
}

const within = (from: StretchedFrom, start: number, end: number): boolean => end > from.offset && start < from.offset + from.length;

/** The recording's changed notes (src/core/notes.ts) as the stretched take plays them; the ones outside its part are left out. */
export function notesForStretched(notes: TakeNotes | undefined, from: StretchedFrom): TakeNotes {
  const inside: TakeNotes = { edits: (notes?.edits ?? []).filter((e) => within(from, e.start, e.end)), splits: (notes?.splits ?? []).filter((s) => inPart(from, s)) };
  return notesMoved(inside, (t) => heardAt(from, t), from.speed);
}

/** The recording's changed notes with the ones in the stretched take's part replaced by that take's own, back at the recorded speed. */
export function notesForRecording(recording: TakeNotes | undefined, stretched: TakeNotes, from: StretchedFrom): TakeNotes {
  const back = notesMoved(stretched, (t) => recordedAt(from, t), 1 / from.speed);
  return {
    edits: [...(recording?.edits ?? []).filter((e) => !within(from, e.start, e.end)), ...back.edits].sort((a, b) => a.start - b.start),
    splits: [...(recording?.splits ?? []).filter((s) => !inPart(from, s)), ...back.splits].sort((a, b) => a - b),
  };
}

// ==== Files ====

const FOLDER = 'stretched';

/** Where a stretched take's file is in the song's folder, apart from the recordings in `audio/`. */
export function stretchedFile(takeId: string, ext: string): string {
  return `${FOLDER}/${takeId}.${ext}`;
}

/** The files of the song's stretched takes, the ones that went to Recently Deleted with their recording included. */
export function stretchedFiles(song: Pick<Song, 'takes' | 'deletedTakes'>): Set<string> {
  return new Set([...song.takes, ...(song.deletedTakes ?? []).flatMap((d) => d.stretched ?? [])].filter((t) => t.stretched).map((t) => t.file));
}

/** `Take.stretched` as a song file has it, or nothing when it can't be read. */
export function parseStretched(v: unknown): Pick<Take, 'stretched'> {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : NaN);
  const [offset, length, speed] = [n(s.offset), n(s.length), n(s.speed)];
  if (typeof s.takeId !== 'string' || !s.takeId || !(offset >= 0) || !(length > 0) || !(speed > 0)) return {};
  return { stretched: { takeId: s.takeId, offset, length, speed } };
}
