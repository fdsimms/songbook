import type { ListenedRecording, SongAudioNative } from '../../modules/song-audio';
import { newId } from '../core/id';
import { LISTEN_STEP, playedAlong, stretchToCheck } from '../core/listening';
import { recordedInputs } from '../core/recordingInput';
import { worthKeeping } from '../core/speakerTakes';
import type { Storage } from './storage';

/** What was heard, when someone played along: how loud it is a step at a time (`LISTEN_STEP`), and whether that's them alone, not the song from the speaker as well. */
export interface HeardPlaying {
  levels: number[];
  alone: boolean;
}

/** Every file of `run`, each input's and what played under it. */
export function filesOf(run: ListenedRecording): string[] {
  return [...new Set([run.path, ...recordedInputs(run).map((i) => i.path), ...(run.played ? [run.played.path] : [])])];
}

/** The loudest of the inputs at each step. */
function loudest(inputs: readonly number[][]): number[] {
  return inputs.reduce((all, one) => (all.length >= one.length ? all.map((v, i) => Math.max(v, one[i] ?? 0)) : one.map((v, i) => Math.max(v, all[i] ?? 0))), []);
}

/**
 * Whether someone played along with the song in what was heard (src/core/listening.ts), null when nobody did. Over the
 * speaker the song is taken out of the stretch that looks likeliest, and what's left is looked at. One that
 * can't be looked at that way counts when there's anything in it, since once it's gone it's gone.
 */
export async function heardPlaying(engine: SongAudioNative, run: ListenedRecording, storage: Storage): Promise<HeardPlaying | null> {
  const levels = loudest(await Promise.all(recordedInputs(run).map((i) => engine.peaks(i.path, LISTEN_STEP))));
  if (!playedAlong(levels)) return null;
  if (!run.played) return { levels, alone: true };
  const made: string[] = [];
  try {
    const into = run.firstSampleAt - run.played.firstSampleAt;
    const part = stretchToCheck(levels, await engine.peaks(run.played.path, LISTEN_STEP), into);
    const cut = await engine.extract(run.path, part.from, part.length);
    made.push(cut);
    const out = await engine.removeSong(newId(new Date()), cut, run.played.path, into + part.from);
    if (out) made.push(out.path);
    // The song can't be heard in it, or what was found wasn't the song: it's all them.
    if (!out || !worthKeeping(out)) return { levels, alone: !out };
    const at = Math.round(part.from / LISTEN_STEP);
    const left = await engine.peaks(out.path, LISTEN_STEP);
    return playedAlong(left, levels.slice(at, at + left.length)) ? { levels, alone: false } : null;
  } catch {
    return { levels, alone: false };
  } finally {
    for (const path of made) void storage.files.remove(path).catch(() => {});
  }
}
