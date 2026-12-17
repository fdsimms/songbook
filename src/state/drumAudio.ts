import { useEffect } from 'react';
import { useIsFocused } from 'expo-router';
import { AppState } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { DRUM_SOUNDS, drumVoices } from '../core/drums';
import { writeAudio } from './samples';
import { OUTPUT_RATE } from '../core/synth';
import type { DrumSound } from '../core/types';
import { NO_ENGINE } from './useTransport';

/**
 * Plays one hit of a drum sound on its own, so the sounds can be heard before they are put in a beat
 * (`drumVoices`, src/core/drums.ts, the same samples the Drums track is made of). While a Drums editor
 * is on screen (`useDrumHits`) the engine holds every sound and keeps running (Hits.swift), so a tap
 * plays at once and over whatever plays, without loading anything. Each sound's file is written once a
 * session. src/state/drumAudio.web.ts is the web preview's.
 */

let paths: string[] | null = null;
/** The Drums editors on screen now. */
let users = 0;
/** Whether the engine holds the sounds now. */
let held = false;

/** Every sound's file, in `DRUM_SOUNDS` order, written the first time. */
async function files(): Promise<string[]> {
  if (paths) return paths;
  const voices = drumVoices(OUTPUT_RATE);
  const made: string[] = [];
  for (const sound of DRUM_SOUNDS) made.push(await writeAudio(voices[sound], OUTPUT_RATE));
  paths = made;
  return made;
}

/** Holds the sounds while an editor is on screen and lets them go when none is, as the count is when it runs. */
async function apply(): Promise<void> {
  const engine = SongAudio;
  if (!engine) return;
  held = false;
  if (users > 0) {
    await engine.armHits(await files());
    held = true;
  } else await engine.disarmHits();
}

let queue: Promise<void> = Promise.resolve();

/** `apply`, one at a time: an arm still writing files can't finish after the disarm that followed it. */
function follow(): Promise<void> {
  queue = queue.then(apply, apply);
  return queue;
}

/** Keeps the drum sounds ready while this screen is in view, and again when the app comes back to the front (a call may have stopped the engine). */
export function useDrumHits(): void {
  const shown = useIsFocused();
  useEffect(() => {
    if (!shown || !SongAudio) return;
    users++;
    void follow().catch(() => undefined);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void follow().catch(() => undefined);
    });
    return () => {
      sub.remove();
      users--;
      void follow().catch(() => undefined);
    };
  }, [shown]);
}

/** Plays `sound` at full strength. Resolves once it has started. */
export async function playDrum(sound: DrumSound): Promise<void> {
  const engine = SongAudio;
  if (!engine) throw new Error(NO_ENGINE);
  if (users === 0) return;
  // A tap as the editor opens waits for the sounds to be held; one after an arm that failed (a file
  // that couldn't be written) tries again, and says why if it fails again.
  await queue.catch(() => undefined);
  if (!held) await follow();
  await engine.hit(DRUM_SOUNDS.indexOf(sound));
}
