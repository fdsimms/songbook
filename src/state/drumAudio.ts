import { SongAudio } from '../../modules/song-audio';
import { bassVoice, drumVoices } from '../core/drums';
import { writeAudio } from './samples';
import { OUTPUT_RATE } from '../core/synth';
import type { DrumSound } from '../core/types';
import { engineLoaded } from './engineLoad';
import { ownsEngine, takeEngine } from './engineOwner';
import { NO_ENGINE } from './useTransport';
import { NO_SONG_REVERB } from '../core/songReverb';
import { NO_WHOLE_MIX } from '../core/wholeMix';

/**
 * Plays one hit of a drum sound, or one 808 note, on its own, so the sounds can be heard before they are put in a beat
 * (`drumVoices` and `bassVoice`, src/core/drums.ts, the same samples the Drums track is made of). Written to a temporary
 * file by the engine and played like a scrap, as src/state/earAudio.ts does; each sound's file is kept
 * for the session. Only the latest call plays. src/state/drumAudio.web.ts is the web preview's.
 */

const made = new Map<string, { path: string; duration: number }>();
let latest = 0;
/** The drum sound tester, as src/state/engineOwner.ts knows it. */
const TESTER = {};

/** Plays `sound` at full strength, stopping what plays now. Resolves once it has started, or at once when a later call took its place. */
export function playDrum(sound: DrumSound): Promise<void> {
  return playSamples(sound, () => drumVoices(OUTPUT_RATE)[sound]);
}

/** Plays the 808 at `note` half steps from `key`, as `playDrum` does. */
export function playBass(key: string, note: number): Promise<void> {
  return playSamples(`808 ${key} ${note}`, () => bassVoice(key, note, OUTPUT_RATE));
}

async function playSamples(id: string, make: () => Float32Array): Promise<void> {
  const engine = SongAudio;
  if (!engine) throw new Error(NO_ENGINE);
  const mine = ++latest;
  let file = made.get(id);
  if (!file) {
    const samples = make();
    file = { path: await writeAudio(samples, OUTPUT_RATE), duration: samples.length / OUTPUT_RATE };
    made.set(id, file);
  }
  if (mine !== latest) return;
  takeEngine(TESTER);
  if (engine.isRunning()) await engine.stop();
  engineLoaded(null);
  await engine.load([{ trackId: 'drum-hit', path: file.path, start: 0, offset: 0, length: file.duration }], [{ trackId: 'drum-hit', gain: 1, pan: 0 }], NO_SONG_REVERB, NO_WHOLE_MIX);
  await engine.setSpeed(1, 0);
  if (mine !== latest) return;
  await engine.play(0, [], [{ clip: 0, at: 0, offset: 0, length: file.duration }]);
  if (mine === latest && !engine.isRunning()) throw new Error("The audio engine didn't start.");
}
