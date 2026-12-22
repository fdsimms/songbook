import { SongAudio } from '../../modules/song-audio';
import { SYNTH_VOICES, type SynthVoice } from '../core/synth';
import { scheduleOf } from '../core/timeline';
import type { Song } from '../core/types';
import { heardWithKeys } from '../core/volume';
import { EngineTakenError } from './engineOwner';
import { duckLevels } from './levels';
import { loadClips, soundOf } from './playback';
import type { Storage } from './storage';

/**
 * The sound of a Keys track played live (src/ui/song/PlayKeys.tsx): the engine's own synth (Synth.swift),
 * playing into the track's chain so a key sounds through the track's effects, while the song plays or
 * not. src/state/keysSound.web.ts is the web preview's, the same synth (src/core/liveSynth.ts) through Web
 * Audio.
 */

/** Whether keys can be heard here. */
export function keysHeard(): boolean {
  return !!SongAudio;
}

/**
 * Opens the synth on `trackId`, with `voice`. With nothing playing, the song is loaded first (as Play
 * loads it), so the track's effects are there to play through; while something plays, the engine is left
 * as it is and the keys go through the track if what's loaded has it. The track is heard either way, muted
 * or not (`heardWithKeys`; the transport hears it the same way while the keyboard is open).
 */
export async function openKeys(song: Song, storage: Storage | null, trackId: string, voice: SynthVoice): Promise<void> {
  const engine = SongAudio;
  if (!engine) return;
  if (!engine.isRunning()) {
    try {
      const heard = heardWithKeys(song, trackId);
      // Something started while a file was being fetched: loading now would cut it off.
      const onlyWhileIdle = () => {
        if (engine.isRunning()) throw new EngineTakenError();
      };
      const sound = soundOf(heard, await duckLevels(heard, storage), storage, null);
      await loadClips(engine, onlyWhileIdle, heard, storage, scheduleOf(heard), sound.mix, sound.songReverb, sound.wholeMix);
    } catch {
      // The keys still sound, without the track's effects, until the song is next played.
    }
  }
  await engine.armKeys(trackId, SYNTH_VOICES.indexOf(voice));
}

export function keyDown(pitch: number, velocity: number): void {
  SongAudio?.keysMidi(0x90, pitch, velocity);
}

export function keyUp(pitch: number): void {
  SongAudio?.keysMidi(0x80, pitch, 0);
}

export async function closeKeys(): Promise<void> {
  await SongAudio?.disarmKeys();
}
