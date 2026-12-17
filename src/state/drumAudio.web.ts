import { drumVoices } from '../core/drums';
import { OUTPUT_RATE } from '../core/synth';
import type { DrumSound } from '../core/types';

/** The web preview's drum sound tester, through Web Audio (src/state/drumAudio.ts is the app's). */

let context: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
let voices: ReturnType<typeof drumVoices> | null = null;

export async function playDrum(sound: DrumSound): Promise<void> {
  context ??= new AudioContext();
  await context.resume();
  voices ??= drumVoices(OUTPUT_RATE);
  const samples = voices[sound];
  playing?.stop();
  const buffer = context.createBuffer(1, samples.length, OUTPUT_RATE);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  playing = source;
}

/** Nothing to keep ready here: Web Audio plays a hit at once. */
export function useDrumHits(): void {}
