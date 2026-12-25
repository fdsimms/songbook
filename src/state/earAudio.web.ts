import { renderSound, type Sound } from '../core/ear';
import { OUTPUT_RATE } from '../core/synth';

/** The web preview's ear training sounds, through Web Audio (src/state/earAudio.ts is the app's). */

let context: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
let latest = 0;

function run(s: Sound): Float32Array | null {
  const work = renderSound(s, OUTPUT_RATE);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** The preview makes a sound quickly enough to do it when it's played. */
export function prepareSound(_s: Sound): void {}

export async function playSound(s: Sound): Promise<void> {
  const mine = ++latest;
  context ??= new AudioContext();
  await context.resume();
  const samples = run(s);
  if (mine !== latest || !samples) return;
  playing?.stop();
  const buffer = context.createBuffer(1, samples.length, OUTPUT_RATE);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  playing = source;
}

export async function stopSound(): Promise<void> {
  latest++;
  playing?.stop();
  playing = null;
}
