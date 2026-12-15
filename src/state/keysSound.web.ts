import { LiveSynth } from '../core/liveSynth';
import { OUTPUT_RATE, type SynthVoice } from '../core/synth';
import type { Song } from '../core/types';
import type { Storage } from './storage';

/**
 * The web preview's live keys (src/state/keysSound.ts is the app's): the same synth, src/core/liveSynth.ts,
 * rendered a block at a time through Web Audio. No effects, since the preview has no engine.
 */

let context: AudioContext | null = null;
let node: ScriptProcessorNode | null = null;
let synth: LiveSynth | null = null;

export function keysHeard(): boolean {
  return typeof AudioContext !== 'undefined';
}

export async function openKeys(_song: Song, _storage: Storage | null, _trackId: string, voice: SynthVoice): Promise<void> {
  if (!keysHeard()) return;
  context ??= new AudioContext({ sampleRate: OUTPUT_RATE });
  if (synth) {
    synth.setVoice(voice);
  } else {
    const live = new LiveSynth(voice, context.sampleRate);
    synth = live;
    // A ScriptProcessor rather than a worklet: a worklet needs a module file served beside the page.
    node = context.createScriptProcessor(512, 0, 1);
    node.onaudioprocess = (e) => live.render(e.outputBuffer.getChannelData(0));
    node.connect(context.destination);
  }
  await context.resume();
}

export function keyDown(pitch: number, velocity: number): void {
  if (context?.state === 'suspended') void context.resume();
  synth?.noteOn(pitch, velocity);
}

export function keyUp(pitch: number): void {
  synth?.noteOff(pitch);
}

export async function closeKeys(): Promise<void> {
  synth?.allOff();
  const n = node;
  synth = null;
  node = null;
  // Let the last notes fall away before the sound is taken off.
  setTimeout(() => n?.disconnect(), 700);
}
