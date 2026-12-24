import { useSyncExternalStore } from 'react';
import { SongAudio, type FinishedRecording, type SongAudioNative } from '../../modules/song-audio';
import { storedTakeDb, takeDbOf } from '../core/boost';
import { outputKindOf } from '../core/output';
import { errorDetail } from '../core/failure';
import { newId } from '../core/id';
import { addTake } from '../core/song';
import { couldntTakeOutText, keepsPlayed, playedUnder, swapBack, swapTakes, takenOutText, withoutSong, withoutSongName, worthKeeping, type PlayedUnder, type Swap } from '../core/speakerTakes';
import type { Settings, Song, Take } from '../core/types';
import { recordingBoost } from './boost';
import { beginJob } from './jobs';
import type { Storage } from './storage';
import type { Change } from './useSong';

/**
 * Taking the song out of a recording made over the speaker, by itself after Stop (src/core/speakerTakes.ts
 * decides when, src/core/songRemoval.ts how, and the engine does it): each take the recording became gets a version
 * without the song, which then plays in its place. It goes on if the song's screen is left, as a job on Activity.
 */

/** What the song's screen says about it once it's done. */
export interface TakenOut {
  songId: string;
  text: string;
  /** What to swap back for Undo; null when there's nothing to undo (it couldn't be done). */
  swaps: Swap[] | null;
}

/** How long the message stays up (ms): longer than an undo's, since what it says is new. */
const SHOWN_MS = 8000;

let said: TakenOut | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function say(next: TakenOut | null): void {
  clearTimeout(timer);
  said = next;
  if (next) timer = setTimeout(() => say(null), SHOWN_MS);
  for (const l of listeners) l();
}

/** The message for this song, while it's up. */
export function useTakenOut(songId: string): TakenOut | null {
  const now = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => said,
  );
  return now?.songId === songId ? now : null;
}

export function dismissTakenOut(): void {
  say(null);
}

/** Puts the recordings back where the versions without the song play, which stay in Takes. */
export function undoTakenOut(swaps: readonly Swap[], change: Change): void {
  say(null);
  change((s) => swapTakes(s, swapBack(swaps), new Date()), { now: true });
}

/** What's kept beside a recording about to start, for the song to be taken out of it after, or null for nothing (`keepsPlayed`). */
export function keptUnder(engine: SongAudioNative, settings: Pick<Settings, 'songOut'>, ...plays: Parameters<typeof playedUnder>): PlayedUnder | null {
  const under = playedUnder(...plays);
  return keepsPlayed(settings.songOut, outputKindOf(engine.route().output), under) ? under : null;
}

/** A take a recording became, `from` seconds into it. */
export interface RecordedTake {
  take: Take;
  from: number;
}

/**
 * The takes of `recording` without what was `played` under it, put in their place; `played` is deleted after, whatever
 * happens. Each is turned up as a recording made without the song would be, the passes of a loop alike, except a punch-in,
 * which keeps the level it was given to match the line it's in (`keepLevel`).
 */
export async function takeSongOut(args: {
  song: Pick<Song, 'id' | 'title'>;
  recording: Pick<FinishedRecording, 'firstSampleAt'>;
  played: NonNullable<FinishedRecording['played']>;
  takes: readonly RecordedTake[];
  under: PlayedUnder;
  onTrack: boolean;
  keepLevel: boolean;
  storage: Storage;
  change: Change;
}): Promise<void> {
  const { song, recording, played, takes, under, storage, change } = args;
  const engine = SongAudio;
  const drop = (path: string) => void storage.files.remove(path).catch(() => undefined);
  if (!engine || takes.length === 0) return drop(played.path);
  const names = takes.map((t) => t.take.name);
  const job = beginJob({
    kind: under === 'song' ? 'songOut' : 'clickOut',
    songId: song.id,
    songTitle: song.title,
    takeId: takes.length === 1 ? takes[0].take.id : null,
    target: names.length === 1 ? names[0] : `${names.length} takes`,
    tab: args.onTrack ? 'layers' : 'takes',
    stoppable: true,
  });
  let at = 0;
  const heard = engine.addListener('onSongRemoval', (e) => {
    if (e.id !== job.id) return;
    if (job.stopped()) engine.stopSongRemoval(job.id);
    else job.progress((at + e.done) / takes.length);
  });
  const made: { id: string; path: string }[] = [];
  const unused = new Set<string>();
  try {
    for (const { take, from } of takes) {
      const out = job.stopped() ? null : await engine.removeSong(job.id, storage.library.path(song.id, take.file), played.path, recording.firstSampleAt + from - played.firstSampleAt);
      if (out) unused.add(out.path);
      if (job.stopped()) return job.cancel();
      if (out && worthKeeping(out)) made.push({ id: take.id, path: out.path });
      at += 1;
    }
    // The takes as they are now: one may have been renamed or deleted meanwhile.
    const kept = made.flatMap(({ id, path }) => {
      const source = songAsItIs(change)?.takes.find((t) => t.id === id);
      return source ? [{ source, path }] : [];
    });
    // The song was too quiet for the microphone to hear, so the recording is as it should be.
    if (kept.length === 0) return job.cancel();
    const db = args.keepLevel ? null : Math.min(...(await Promise.all(kept.map((k) => recordingBoost(k.path)))));
    const now = new Date();
    const loopId = newId(now);
    const versions: { from: string; take: Take }[] = [];
    for (const { source, path } of kept) {
      const imported = await storage.library.importRecording(song.id, path, source.duration, withoutSongName(source, under), now);
      unused.delete(path);
      versions.push({ from: source.id, take: withoutSong(imported, source, under, loopId, storedTakeDb(db ?? takeDbOf(source))) });
    }
    const swaps: Swap[] = versions.map((v) => ({ from: v.from, to: v.take.id }));
    // The takes first, outside undo, as a recording's are; playing them instead is a step of its own.
    change((s) => versions.reduce((acc, v) => addTake(acc, v.take, now), s), { now: true, history: false });
    change((s) => swapTakes(s, swaps, now), { now: true });
    job.finish();
    say({ songId: song.id, text: takenOutText(kept.map((k) => k.source.name), under), swaps });
  } catch (e) {
    job.fail(errorDetail(e));
    say({ songId: song.id, text: couldntTakeOutText(names, under), swaps: null });
  } finally {
    heard.remove();
    drop(played.path);
    unused.forEach(drop);
  }
}

/** The song as `change` has it this moment. */
function songAsItIs(change: Change): Song | null {
  let now: Song | null = null;
  change((s) => {
    now = s;
    return s;
  });
  return now;
}
