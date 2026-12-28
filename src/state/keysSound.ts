import { SongAudio } from '../../modules/song-audio';
import { errorDetail } from '../core/failure';
import type { KeysSound } from '../core/instruments';
import { SYNTH_VOICES } from '../core/synth';
import { scheduleOf } from '../core/timeline';
import type { Song } from '../core/types';
import { heardWithKeys, isSilenced } from '../core/volume';
import { EngineTakenError } from './engineOwner';
import { duckLevels } from './levels';
import { loadClips } from './playback';
import { soundOf } from './songSound';
import { enginePlugin, ensurePluginStates, notePluginFailure } from './plugins';
import type { Storage } from './storage';

/**
 * The sound of a Keys track played live (src/ui/song/PlayKeys.tsx): the engine's own synth (Synth.swift),
 * or the instrument from another app the track is on (src/core/instruments.ts), playing into the track's chain so a key sounds through the track's effects, while the song plays or
 * not. src/state/keysSound.web.ts is the web preview's, the same synth (src/core/liveSynth.ts) through Web
 * Audio.
 */

/** Whether keys can be heard here. */
export function keysHeard(): boolean {
  return !!SongAudio;
}

/**
 * Opens the synth on `trackId`, with `sound`. With nothing playing, the song is loaded first (as Play
 * loads it), so the track's effects are there to play through; while something plays, the engine is left
 * as it is and the keys go through the track if what's loaded has it. The track is heard either way, muted
 * or not (`heardWithKeys`; the transport hears it the same way while the keyboard is open), unless `asMixed`: then its
 * mute and solo are left as they are, and while they silence it the keys go straight to the output, so a tap is still heard.
 *
 * An instrument that can't be opened here leaves the keys on the track's Tinpan sound, and why is noted for
 * the screens to say (`usePluginFailure`). True when the keys play what was asked for.
 *
 * A Drums track (`voice` null) has no Tinpan sound here: with no instrument, or one that can't be opened, the live
 * keys are closed and its pads play Tinpan's kit (src/state/drumAudio.ts).
 */
export async function openKeys(song: Song, storage: Storage | null, trackId: string, { voice, instrument }: KeysSound, asMixed: boolean): Promise<boolean> {
  const engine = SongAudio;
  if (!engine) return false;
  if (voice === null && !instrument) {
    await engine.disarmKeys();
    return true;
  }
  if (!engine.isRunning()) {
    try {
      const heard = asMixed ? song : heardWithKeys(song, trackId);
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
  const through = asMixed && silent(song, trackId) ? '' : trackId;
  if (instrument && storage) {
    try {
      const native = enginePlugin(song.id, instrument, storage);
      // Settings the other device saved may not be here yet; without them it opens as it starts.
      if (native.state) await storage.ensureDownloaded(native.state).catch(() => undefined);
      await engine.armKeys(through, voice === null ? 0 : SYNTH_VOICES.indexOf(voice), native);
      notePluginFailure(trackId, instrument.id, null);
      return true;
    } catch (e) {
      notePluginFailure(trackId, instrument.id, errorDetail(e));
    }
  }
  if (voice === null) {
    await engine.disarmKeys();
    return false;
  }
  await engine.armKeys(through, SYNTH_VOICES.indexOf(voice), null);
  return !instrument;
}

/**
 * The song's mix as it is now, handed to what's loaded, so an effect changed with nothing playing is heard on the next
 * key. While the song plays the transport does this itself (useTransport.ts).
 */
export async function refreshKeysMix(song: Song, storage: Storage | null, trackId: string): Promise<void> {
  const engine = SongAudio;
  if (!engine) return;
  const heard = heardWithKeys(song, trackId);
  const sound = soundOf(heard, await duckLevels(heard, storage), storage, null);
  if (storage) await ensurePluginStates([...sound.mix, sound.wholeMix], storage);
  await engine.setMix(sound.mix, sound.songReverb, sound.wholeMix);
}

/** Whether the track's mute, or another's solo, keeps it from being heard. */
export function silent(song: Song, trackId: string): boolean {
  const track = song.tracks.find((t) => t.id === trackId);
  return !!track && isSilenced(track, song.tracks);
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
