import { SongAudio } from '../../modules/song-audio';
import { errorDetail } from '../core/failure';
import { atRecordedSpeed, isRecordedSpeed, newStretchId, playStretched, recordedPart, stretchedTake, stretchRefusal, type Stretch } from '../core/stretch';
import { newId } from '../core/id';
import { sameStretch } from '../core/reverse';
import type { Clip, Song } from '../core/types';
import { beginJob } from './jobs';
import { statusStore } from './statusStore';
import type { Storage } from './storage';
import type { Change } from './useSong';

/**
 * Making the sound of a stretched clip (src/core/stretch.ts says which part of the recording, how fast and how
 * long): the engine renders it through Apple's time-pitch, it's moved into the song's `stretched/` folder, and
 * the clip plays it. Until then the clip is drawn at its new size and plays as it did. Stretching it again
 * before that lets the first one go.
 */

/** `dragging` is where an edge is while it's held, for the numbers in the clip's panel; `source` is the clip the sound is being made from. */
export type StretchStatus = { kind: 'dragging'; to: Stretch } | { kind: 'making'; to: Stretch; source: Clip } | { kind: 'failed'; reason: string };

const status = statusStore<StretchStatus>();
/** What's happening with a clip's stretch, by the clip's id. */
export const useStretchStatus = status.use;
export const setStretchStatus = status.set;

/** The sound being made for a clip, while the clip still plays what it's being made from. */
export function stretchMaking(now: StretchStatus | null, clip: Clip): Extract<StretchStatus, { kind: 'making' }> | null {
  return now?.kind === 'making' && sameStretch(clip, now.source) ? now : null;
}

/** The last stretch asked for on each clip: one that finishes after another was asked for isn't used. */
const latest = new Map<string, number>();
let runs = 0;

function unavailable(): string | null {
  return SongAudio ? null : 'Stretching a clip works in the iPhone and Mac app.';
}

/** Plays the clip as `to` says, or its recording again when that's the speed it was recorded at. One Undo step. */
export async function stretchClip({ song, clip, to, storage, change }: { song: Song; clip: Clip; to: Stretch; storage: Storage | null; change: Change }): Promise<void> {
  const run = ++runs;
  latest.set(clip.id, run);
  const part = recordedPart(song, clip);
  if (!part) return status.set(clip.id, null);
  if (isRecordedSpeed(to.speed)) {
    status.set(clip.id, null);
    return change((s) => atRecordedSpeed(s, clip, newId, new Date(), to.start), { now: true });
  }
  const refusal = unavailable() ?? stretchRefusal(part);
  const engine = SongAudio;
  if (refusal || !engine || !storage) return status.set(clip.id, refusal ? { kind: 'failed', reason: refusal } : null);
  status.set(clip.id, { kind: 'making', to, source: clip });
  const job = beginJob({ kind: 'stretch', songId: song.id, songTitle: song.title, takeId: null, target: part.take.name, tab: 'layers', stoppable: false });
  const superseded = () => latest.get(clip.id) !== run;
  try {
    const path = storage.library.path(song.id, part.take.file);
    await storage.ensureDownloaded(path);
    if (superseded()) return job.cancel();
    const temp = await engine.stretch(path, part.offset, part.length, to.speed, 0, to.length);
    if (superseded()) return job.cancel();
    const id = newStretchId(new Date());
    const take = stretchedTake(id, await storage.library.importStretched(song.id, temp, id), part, to, new Date());
    if (superseded()) return job.cancel();
    let landed = false;
    change(
      (s) => {
        const next = playStretched(s, clip, to, take, newId, new Date());
        landed = next !== s;
        return next;
      },
      { now: true },
    );
    job.finish();
    status.set(clip.id, landed ? null : { kind: 'failed', reason: 'The clip changed while it was being stretched, so it was left as it is. Stretch it again.' });
  } catch (e) {
    if (superseded()) return job.cancel();
    // The engine calls everything it renders this way a fitted version.
    const reason = errorDetail(e).replace('The fitted version', 'The stretched sound');
    job.fail(reason);
    status.set(clip.id, { kind: 'failed', reason: `Couldn't stretch the clip. ${reason}`.trim() });
  }
}
