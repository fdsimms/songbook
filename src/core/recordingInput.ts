/**
 * Which microphone records, and how: the choice in Settings (`Settings.input`, `stereo`, `rawInput`,
 * `inputGains`), what the Recording settings offer for the microphone in use, and what the engine is
 * told (`nativeInputOptions`). The engine only applies it: it picks the port with that id if it's
 * plugged in, turns stereo on only on the iPhone's own microphone, and sets the level (full unless one is chosen) only where iOS
 * lets it.
 */

import type { Settings } from './types';

/** What kind of microphone an input is, from iOS's port type (modules/song-audio `inputs`). */
export type InputKind = 'builtIn' | 'headset' | 'usb' | 'other';

export const INPUT_KIND_LABEL: Record<InputKind, string> = {
  builtIn: 'Built in',
  headset: 'Wired headphones',
  usb: 'USB audio',
  other: 'Plugged in',
};

/** A microphone the phone can record from now, as modules/song-audio `inputs` lists it. */
export interface InputInfo {
  /** iOS's id for it, the same each time it's plugged in. */
  uid: string;
  name: string;
  kind: InputKind;
  /** It can record in stereo (the iPhone's own microphones on most models). */
  stereo: boolean;
  /** iOS is recording from this one now. */
  current: boolean;
  /** Its level can be set from the phone. iOS says so only for the one in use (`current`). */
  gainSettable: boolean;
  /** Its level now, 0 to 1, where `gainSettable`. */
  gain: number | null;
}

/**
 * The microphone a recording would use: the chosen one if it's plugged in, otherwise the one iOS is
 * using now (its own choice), otherwise the first listed.
 */
export function inputInUse(inputs: readonly InputInfo[], chosen: string | null): InputInfo | null {
  return inputs.find((i) => i.uid === chosen) ?? inputs.find((i) => i.current) ?? inputs[0] ?? null;
}

/** Whether "Record in stereo" is offered for this microphone: only the iPhone's own, where it can. */
export function stereoOffered(input: InputInfo | null): boolean {
  return !!input && input.kind === 'builtIn' && input.stereo;
}

/** Whether "Input level" is offered for this microphone. */
export function gainOffered(input: InputInfo | null): boolean {
  return !!input && input.gainSettable;
}

/** The level a microphone records at: the one set for it here, or what the phone has now. */
export function inputGainOf(settings: Pick<Settings, 'inputGains'>, input: InputInfo): number {
  const set = settings.inputGains[input.uid];
  return clampGain(set ?? input.gain ?? 1);
}

export function clampGain(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** What modules/song-audio `setInputOptions` takes: '' for no chosen microphone. */
export interface NativeInputOptions {
  uid: string;
  stereo: boolean;
  raw: boolean;
  /** Levels set here, by microphone id; one not listed records at full level where iOS allows it. */
  gains: Record<string, number>;
}

export function nativeInputOptions(settings: Pick<Settings, 'input' | 'stereo' | 'rawInput' | 'inputGains'>): NativeInputOptions {
  return { uid: settings.input ?? '', stereo: settings.stereo, raw: settings.rawInput, gains: settings.inputGains };
}

/** Reads `Settings.inputGains` from a saved file: only numbers, held to 0 to 1. */
export function parseInputGains(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [uid, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[uid] = clampGain(v);
  }
  return out;
}
