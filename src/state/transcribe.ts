import { useCallback, useSyncExternalStore } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { errorDetail } from '../core/failure';
import { transcriptLines, type HeardWord } from '../core/transcript';
import type { Song, Take } from '../core/types';
import type { Storage } from './storage';

export type WriteDownResult = { ok: true; text: string; words: HeardWord[] } | { ok: false; reason: string };

/**
 * The words sung in a take, as lyric lines (src/core/transcript.ts) and each word with its time in the
 * take, from speech recognition run on this device only (modules/song-audio `transcribe`). Nothing is
 * sent anywhere.
 */
export async function writeDownTake(song: Song, take: Take, storage: Storage): Promise<WriteDownResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Writing down the words works in the iPhone and Mac app.' };
  if (!(await engine.requestSpeech())) {
    return { ok: false, reason: "Tinpan can't use speech recognition. Turn it on in the Settings app, under Tinpan." };
  }
  const path = storage.library.path(song.id, take.file);
  try {
    await storage.ensureDownloaded(path);
    const words = await engine.transcribe(path);
    const lines = transcriptLines(words);
    if (lines.length === 0) return { ok: false, reason: `No words were heard in ${take.name}.` };
    return { ok: true, text: lines.join('\n'), words };
  } catch (e) {
    return { ok: false, reason: errorDetail(e) };
  }
}

// ==== Where a take's write-down is held ====

export type WriteDownState = { kind: 'idle' } | { kind: 'busy' } | { kind: 'draft'; text: string } | { kind: 'failed'; reason: string } | { kind: 'added' };

const IDLE: WriteDownState = { kind: 'idle' };

/**
 * Each take's write-down (by song and take), kept outside the screens for the session: its row closes
 * when another take opens, and the Takes tab goes when another tab shows, and neither may lose a
 * corrected draft or a transcription still running.
 */
const writeDowns = new Map<string, WriteDownState>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setWriteDown(songId: string, takeId: string, state: WriteDownState): void {
  const key = `${songId}/${takeId}`;
  if (state.kind === 'idle') writeDowns.delete(key);
  else writeDowns.set(key, state);
  for (const l of listeners) l();
}

/** The take's write-down and a way to change it. */
export function useWriteDown(songId: string, takeId: string): [WriteDownState, (state: WriteDownState) => void] {
  const key = `${songId}/${takeId}`;
  const state = useSyncExternalStore(subscribe, () => writeDowns.get(key) ?? IDLE);
  const set = useCallback((next: WriteDownState) => setWriteDown(songId, takeId, next), [songId, takeId]);
  return [state, set];
}
