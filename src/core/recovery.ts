/**
 * Getting back a recording the app was killed in the middle of (a crash, a dead battery, iOS ending
 * the app in the background). The engine writes a recording to a temporary file named `take-<id>`
 * as PCM in a .caf, which can be read however far it got, and turns it into a lossless .m4a only
 * when the recording stops (`SongAudioModule.swift` `beginRecording`, `endRecording`). JS leaves a
 * small note beside it (`take-<id>.json`) saying where the recording was headed. On the next launch
 * `Library.rescueRecordings` reads what is left with the functions here and puts each recording in
 * that song's folder, where `Library.strayRecordings` offers it back, or in the rummage bin.
 *
 * A recording of several inputs of an interface is one file per input, `take-<id>-ch3.caf` for input 3
 * and `take-<id>-ch1-2.caf` for a stereo pair (`inputFileSuffix`), with the one note beside them named
 * `take-<id>.json`. They are one recording that went one place: every file goes where the note says,
 * and each comes back as a take of its own, named for its input (`recoveredTakeName`).
 */

import { groupLabel } from './recordingInput';

/** A recording the engine was writing, as it is named in the temporary folder (the .caf, or the .m4a it was converted to). */
const LEFT_RECORDING = /^(take-[\w-]+)\.(m4a|caf)$/i;
const NOTE_FILE = /^(take-[\w-]+)\.json$/i;

/** Where a recording is headed: a song's takes, or the rummage bin. */
export type RecordingTarget = { kind: 'song'; songId: string } | { kind: 'scraps' };

export interface RecordingNote {
  version: 1;
  target: RecordingTarget;
  startedAt: string;
}

/** What an input's file's name ends with before its extension: `-ch3`, or `-ch1-2` for a stereo pair (inputs counted from 1). */
const INPUT_SUFFIX = /-ch(\d+)(?:-(\d+))?$/i;

/** The ending the engine gives the file of the inputs `channels` (counted from 0), e.g. `-ch3`; nothing for a recording of the one input the phone gave. */
export function inputFileSuffix(channels: readonly number[]): string {
  return channels.length === 0 ? '' : `-ch${channels.map((c) => c + 1).join('-')}`;
}

/** The inputs (counted from 0) a recording's file name says it holds, none for a plain one. */
export function inputsOfFile(name: string): number[] {
  const m = INPUT_SUFFIX.exec(name.replace(/\.\w+$/, ''));
  return m ? [Number(m[1]) - 1, ...(m[2] ? [Number(m[2]) - 1] : [])] : [];
}

/** The recording a file belongs to, as `take-<id>`: the same for all the files of several inputs. */
const recordingOf = (stem: string) => stem.replace(INPUT_SUFFIX, '');

/** The note kept beside the temporary file at `audioPath` (any directory), named after the recording, not the input. */
export function noteFileOf(audioPath: string): string {
  return audioPath.replace(/\.\w+$/, '').replace(INPUT_SUFFIX, '') + '.json';
}

export function serializeNote(target: RecordingTarget, now: Date): string {
  const note: RecordingNote = { version: 1, target, startedAt: now.toISOString() };
  return JSON.stringify(note);
}

/** The note as written, or null when it can't be read (a note cut off mid-write, or from something else). */
export function parseNote(text: string | null): RecordingNote | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as Partial<RecordingNote> | null;
    const t = raw?.target;
    if (raw?.version !== 1 || !t || typeof raw.startedAt !== 'string') return null;
    if (t.kind === 'scraps') return { version: 1, target: { kind: 'scraps' }, startedAt: raw.startedAt };
    if (t.kind === 'song' && typeof t.songId === 'string' && t.songId) return { version: 1, target: t, startedAt: raw.startedAt };
  } catch {
    // Falls through: no usable note.
  }
  return null;
}

export interface LeftRecording {
  /** The file to keep. */
  audio: string;
  /** Files of the same recording to delete: an .m4a the conversion was still writing when the .caf is there to start again from. */
  superseded: string[];
  /** The note's file name when there is one: the same for every file of one recording of several inputs. */
  note: string | null;
  /** The recording it is a file of, `take-<id>`: files with the same one are put in the same place. */
  recording: string;
}

/**
 * The recordings in a temporary folder worth keeping, one per `take-<id>`, and the notes with no
 * recording beside them. Only the engine's own recordings count, never a cut, a mix or a synth file.
 * With both a .caf and an .m4a of one recording the .caf is kept: it is the whole of what was heard,
 * and the .m4a is a conversion that may have been cut off. A recording of several inputs is one entry
 * per file, each with its recording's note, and that note is a stray only when none of its files is there.
 */
export function leftRecordings(names: readonly string[]): { recordings: LeftRecording[]; strayNotes: string[] } {
  const byStem = new Map<string, { caf?: string; m4a?: string }>();
  for (const name of names) {
    const m = LEFT_RECORDING.exec(name);
    if (!m) continue;
    const entry = byStem.get(m[1]) ?? {};
    if (m[2].toLowerCase() === 'caf') entry.caf = name;
    else entry.m4a = name;
    byStem.set(m[1], entry);
  }
  const notes = new Set(names.filter((n) => NOTE_FILE.test(n)));
  const recordings: LeftRecording[] = [];
  for (const [stem, e] of byStem) {
    const audio = e.caf ?? e.m4a!;
    const recording = recordingOf(stem);
    const note = names.includes(`${recording}.json`) ? `${recording}.json` : null;
    recordings.push({ audio, superseded: e.caf && e.m4a ? [e.m4a] : [], note, recording });
    notes.delete(`${recording}.json`);
  }
  return { recordings, strayNotes: [...notes] };
}

/** Where a left recording goes: its song when the note names one that still exists, the rummage bin otherwise. */
export function whereLeft(note: RecordingNote | null, songExists: boolean): RecordingTarget {
  return note?.target.kind === 'song' && songExists ? note.target : { kind: 'scraps' };
}

/** The file a recovered recording gets in a song's audio folder, so `strayOffer` can say where it came from. */
export function recoveredFile(id: string, extension: string, channels: readonly number[] = []): string {
  return `audio/recovered-${id}${inputFileSuffix(channels)}.${extension.replace(/^\./, '') || 'm4a'}`;
}

/** The name a recovered file's take is given: "Recovered take", and the input it was when the recording had several. */
export function recoveredTakeName(file: string): string {
  const channels = inputsOfFile(file);
  return channels.length === 0 ? 'Recovered take' : `Recovered take, ${groupLabel(channels)}`;
}

const isRecovered = (file: string) => /^audio\/recovered-/.test(file);

/** What the song screen says about audio files its takes don't list, and what the button is called. */
export function strayOffer(files: readonly string[]): { text: string; button: string } {
  const n = files.length;
  if (n > 0 && files.every(isRecovered)) {
    return n === 1
      ? { text: 'The app closed while you were recording, but 1 recording was kept.', button: 'Add it back' }
      : { text: `The app closed while you were recording, but ${n} recordings were kept.`, button: 'Add them back' };
  }
  return {
    text: n === 1 ? "1 recording in this song's folder isn't in its list." : `${n} recordings in this song's folder aren't in its list.`,
    button: 'Add them back',
  };
}
