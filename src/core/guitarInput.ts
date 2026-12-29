import type { OutputKind } from './output';
import type { InputInfo } from './recordingInput';

/**
 * Which input the guitar is on (the Guitar tab, src/core/guitar.ts), when it turns on by itself, and what the tab says
 * about hearing it. The engine only opens the input it's told to and says what iOS gave (`openGuitar`).
 */

/** What the engine opened for the guitar. */
export interface GuitarRoute {
  /** The input's id, as `inputs` lists it. */
  uid: string;
  name: string;
  kind: InputInfo['kind'];
  /** How many inputs it sends. */
  channels: number;
  output: OutputKind;
}

/** The inputs a guitar can be on: audio interfaces first, then the headphone jack, where an iRig without USB reads as a headset's microphone. */
export function guitarInputs(inputs: readonly InputInfo[]): InputInfo[] {
  return [...inputs.filter((i) => i.kind === 'usb'), ...inputs.filter((i) => i.kind === 'headset')];
}

/**
 * The input the guitar turns on with: the one picked (`chosen`, its id) while it's plugged in, else the first audio interface.
 * Never a headset on its own: one is as likely to be earphones with a microphone, which would play the room back into them.
 */
export function guitarInput(inputs: readonly InputInfo[], chosen: string | null): InputInfo | null {
  const usable = guitarInputs(inputs);
  return usable.find((i) => i.uid === chosen) ?? usable.find((i) => i.kind === 'usb') ?? null;
}

/**
 * Which of an interface's inputs (counted from 0) the guitar is on: the one picked for it while it still sends that many, else its first.
 * An iRig sending three has the phone's own sound on the first two (its loopback, which would feed back) and the guitar on the third.
 */
export function guitarChannel(route: Pick<GuitarRoute, 'name' | 'channels'>, picked: number | undefined): number {
  if (picked !== undefined && Number.isInteger(picked) && picked >= 0 && picked < route.channels) return picked;
  return /irig/i.test(route.name) && route.channels === 3 ? 2 : 0;
}

/**
 * Whether the guitar turns on by itself for `input`: its switch is on (`wanted`), and either the Guitar tab is open (`onTab`), or it
 * was on with this very input until iOS or a loose cable stopped it (`was`, the input's id). So plugging an interface in to record a
 * voice on a song's screen never plays it through an amp.
 */
export function turnsOnItself(input: Pick<InputInfo, 'uid'> | null, at: { wanted: boolean; onTab: boolean; was: string | null }): boolean {
  return !!input && at.wanted && (at.onTab || at.was === input.uid);
}

/** Why what iOS opened can't be the guitar, or null when it can: another microphone than the one asked for, which through an amp would howl. */
export function wrongInput(route: Pick<GuitarRoute, 'uid' | 'name'>, asked: Pick<InputInfo, 'uid' | 'name'>): string | null {
  if (route.uid === asked.uid) return null;
  return `${route.name ? `The ${route.name} is` : 'Another microphone is'} being used instead of the ${asked.name}. Unplug it and plug it in again.`;
}

/** How often it may be turned on again after iOS stopped it, within `COMES_BACK_MS`, before it's left off: an interface with a loose cable would go round and round. */
export const COMES_BACK_TIMES = 4;
export const COMES_BACK_MS = 10_000;

/** Whether to turn it on again after iOS stopped it, `recent` being when it was before (ms, any order). */
export function comesBack(recent: readonly number[], now: number): boolean {
  return recent.filter((t) => now - t < COMES_BACK_MS).length < COMES_BACK_TIMES;
}

/** Something about the guitar worth saying in the tuner's place, a title and what to do. */
export interface GuitarNotice {
  title: string;
  body: string;
}

export const PLUG_IN: GuitarNotice = { title: 'Plug in your guitar', body: 'Connect an iRig or another audio interface, and it turns on by itself.' };

/** Outputs that play what's sent to them a good part of a second later. */
const LATE: Partial<Record<OutputKind, string>> = { bluetooth: 'Bluetooth', airplay: 'AirPlay' };

/** What the tab says over the tuner while the guitar is on, or null for nothing: the loudest problem first. `device` is what this one is called ("iPhone"). */
export function guitarNotice(route: GuitarRoute, tooLoud: boolean, device: string): GuitarNotice | null {
  const gain = /irig/i.test(route.name) ? 'the iRig' : `the ${route.kind === 'usb' ? 'interface' : 'adapter'}`;
  if (tooLoud) return { title: 'Too loud', body: `Turn down the gain on ${gain} until this goes away.` };
  const late = LATE[route.output];
  if (late) return { title: "You'll hear yourself late", body: `${late} adds a delay. Use wired headphones or the ${device}'s speaker.` };
  return null;
}
