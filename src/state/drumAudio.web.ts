import { bassVoice, drumVoices } from '../core/drums';
import { OUTPUT_RATE } from '../core/synth';
import { isOwnSound } from '../core/drumRows';
import type { Drums, DrumSound, KitSound, Song } from '../core/types';
import type { Storage } from './storage';

/** The web preview's drum sound tester, through Web Audio (src/state/drumAudio.ts is the app's). */

let context: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
let voices: ReturnType<typeof drumVoices> | null = null;

/** The web preview reads no files, so a row of the person's own is silent here. */
export async function playRow(_storage: Storage | null, _song: Song, drums: Drums, sound: DrumSound, gain = 1): Promise<void> {
  if (drums.rows?.[sound]?.sample || isOwnSound(sound)) throw new Error('Your own sounds play in the iPhone and Mac app.');
  await playDrum(sound, gain);
}

/** The web preview reads no files. */
export async function playFile(_path: string): Promise<void> {
  throw new Error('Your own sounds play in the iPhone and Mac app.');
}

export async function playDrum(sound: KitSound, gain = 1): Promise<void> {
  voices ??= drumVoices(OUTPUT_RATE);
  await playSamples(voices[sound], gain);
}

export async function playBass(key: string, note: number, drive: number): Promise<void> {
  await playSamples(bassVoice(key, note, drive, OUTPUT_RATE));
}

async function playSamples(samples: Float32Array, gain = 1): Promise<void> {
  context ??= new AudioContext();
  await context.resume();
  playing?.stop();
  const buffer = context.createBuffer(1, samples.length, OUTPUT_RATE);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const level = context.createGain();
  level.gain.value = gain;
  source.connect(level).connect(context.destination);
  source.start();
  playing = source;
}

/** Nothing to keep ready here: Web Audio plays a hit at once. */
export function useDrumHits(): void {}
