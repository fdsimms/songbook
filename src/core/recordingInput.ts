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

const INPUT_KIND_LABEL: Record<InputKind, string> = {
  builtIn: 'Built in',
  headset: 'In wired headphones',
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
  /**
   * How many inputs iOS says it can send at once: what it lists for the port, or the most the session
   * allows while this is the one in use. 0 when iOS doesn't say, which is how an interface that isn't
   * plugged in as the current route reads (see `multiOffered`).
   */
  channels: number;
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
  /** How many inputs to ask the interface for (`neededChannels`), or 0 to leave the session as it is. */
  channels: number;
}

export function nativeInputOptions(settings: Pick<Settings, 'input' | 'stereo' | 'rawInput' | 'inputGains' | 'armedInputs'>): NativeInputOptions {
  const armed = settings.input ? settings.armedInputs[settings.input] ?? [] : [];
  return { uid: settings.input ?? '', stereo: settings.stereo, raw: settings.rawInput, gains: settings.inputGains, channels: neededChannels(armed) };
}

/**
 * Starts a recording (`start`, which asks the engine for it straight away) without the phone's processing for
 * speech, whatever Settings says, and leaves the engine as it was (`set`) for the next one. For a recording of a
 * place (src/state/realRoom.ts): that processing works on a voice, and would change how the room rings.
 *
 * The engine keeps the choice and reads it only as a recording starts, taking what it's asked in order. So the three
 * are asked for together, with nothing awaited between them: nothing else can start recording with this one's choice.
 */
export function recordUnprocessed<T>(engine: { setInputOptions(options: NativeInputOptions): Promise<void> }, set: NativeInputOptions, start: () => Promise<T>): Promise<T> {
  if (set.raw) return start();
  const ask = (options: NativeInputOptions) => void engine.setInputOptions(options).catch(() => undefined);
  ask({ ...set, raw: true });
  try {
    return start();
  } finally {
    ask(set);
  }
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

// ==== Several inputs of an interface at once ====

/**
 * An audio interface's inputs recorded together, each onto its own track (issue #37). One file is
 * written per `InputGroup`: a single input (mono), or two neighbouring inputs as one stereo file. This
 * file decides what is offered, what is asked of the engine, which track and which take name each file
 * gets, and what to tell the person when the interface sent fewer inputs than were armed. The engine
 * (modules/song-audio `recordInputs`) only records the channels it is told to and reports what it did.
 *
 * Why a stereo pair is offered as well as separate inputs: a pair is the one way to keep two
 * microphones that belong together (overheads, a stereo piano) as one track with its image intact, and
 * separate mono inputs are the way to mix a guitar and a voice apart. They are different choices for
 * the same two inputs, so both are offered, as a choice on each input (`setInputChoice`); arming one takes the other off.
 * Only the aligned pairs of an interface are offered (1 and 2, 3 and 4), the way an interface wires
 * its own stereo inputs, which keeps every channel in at most one pair.
 */

/** The inputs one file holds, counted from 0: one, or two next to each other (a pair starts on an even one). */
export type InputGroup = number[];

/** The most inputs offered. A class-compliant interface with more is rare, and the engine only writes two channels to a file. */
export const MOST_INPUTS = 16;

/** Whether the setup for several inputs is offered for this microphone: an interface with more than one input to send. */
export function multiOffered(input: InputInfo | null): boolean {
  return !!input && (input.kind === 'usb' || input.kind === 'other') && input.channels >= 2;
}

/** How many inputs are offered for it, 0 where `multiOffered` is false. */
export function inputCount(input: InputInfo | null): number {
  return multiOffered(input) ? Math.min(MOST_INPUTS, input!.channels) : 0;
}

/** The line under a microphone in Settings: how many inputs an interface sends, otherwise what kind it is. */
export function inputKindLine(input: InputInfo): string {
  return multiOffered(input) ? `${inputCount(input)} inputs` : INPUT_KIND_LABEL[input.kind];
}

/** How one input of an interface records: not at all, on its own track, or with its pair as one stereo track. */
export type InputChoice = 'off' | 'mono' | 'pair';

/** The aligned pair an input belongs to (1 and 2, 3 and 4), or null for a last odd input of `count`. */
export function pairOf(input: number, count: number): InputGroup | null {
  const first = input - (input % 2);
  return first + 1 < count ? [first, first + 1] : null;
}

/** What `input` records as now. */
export function inputChoiceOf(groups: readonly InputGroup[], input: number, count: number): InputChoice {
  if (isArmed(groups, [input])) return 'mono';
  const pair = pairOf(input, count);
  return pair && isArmed(groups, pair) ? 'pair' : 'off';
}

/**
 * Sets how `input` records. Mono or Off takes apart a pair it was in, so its partner goes off; a pair
 * takes both inputs off any other group.
 */
export function setInputChoice(groups: readonly InputGroup[], input: number, count: number, choice: InputChoice): InputGroup[] {
  const pair = pairOf(input, count);
  if (choice === 'pair') return pair ? setArmed(groups, pair, true) : [...groups];
  const apart = pair && isArmed(groups, pair) ? setArmed(groups, pair, false) : [...groups];
  return setArmed(apart, [input], choice === 'mono');
}

/** "Input 3" for one, "Inputs 1 and 2" for a pair: also the name of the track and the take. */
export function groupLabel(group: InputGroup): string {
  return group.length === 1 ? `Input ${group[0] + 1}` : `Inputs ${group[0] + 1} and ${group[1] + 1}`;
}

const sameGroup = (a: InputGroup, b: InputGroup) => a.length === b.length && a.every((c, i) => c === b[i]);
const overlaps = (a: InputGroup, b: InputGroup) => a.some((c) => b.includes(c));

/**
 * What was saved for an interface, read back safely: only a single input or an aligned pair, none
 * twice, past `count` dropped (when given), in the order of the interface. The earlier of two groups
 * that share an input wins.
 */
export function cleanGroups(raw: unknown, count: number = MOST_INPUTS): InputGroup[] {
  if (!Array.isArray(raw)) return [];
  const out: InputGroup[] = [];
  for (const g of raw) {
    if (!Array.isArray(g) || g.length < 1 || g.length > 2 || !g.every((c) => Number.isInteger(c) && c >= 0 && c < Math.min(count, MOST_INPUTS))) continue;
    const group = [...(g as number[])].sort((a, b) => a - b);
    if (group.length === 2 && !(group[0] % 2 === 0 && group[1] === group[0] + 1)) continue;
    if (out.some((o) => overlaps(o, group))) continue;
    out.push(group);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Reads `Settings.armedInputs` from a saved file. */
export function parseArmedInputs(raw: unknown): Record<string, InputGroup[]> {
  const out: Record<string, InputGroup[]> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [uid, groups] of Object.entries(raw as Record<string, unknown>)) {
    const clean = cleanGroups(groups);
    if (clean.length > 0) out[uid] = clean;
  }
  return out;
}

/** Whether `group` is armed as it is (one input on its own, or exactly that pair). */
export function isArmed(groups: readonly InputGroup[], group: InputGroup): boolean {
  return groups.some((g) => sameGroup(g, group));
}

/** Arms or disarms `group`. Arming one takes off whatever shared an input with it. */
export function setArmed(groups: readonly InputGroup[], group: InputGroup, on: boolean): InputGroup[] {
  const rest = groups.filter((g) => !overlaps(g, group));
  return cleanGroups(on ? [...rest, group] : groups.filter((g) => !sameGroup(g, group)));
}

/** How many inputs the interface has to be asked for so the armed ones are all sent: the highest one plus 1. 0 for none. */
export function neededChannels(groups: readonly InputGroup[]): number {
  return groups.reduce((most, g) => Math.max(most, g[g.length - 1] + 1), 0);
}

/**
 * What to record from the interface in use: its armed groups that it has the inputs for. Empty means
 * record as before, the one input the phone gives (an interface that sends one input, none armed, or
 * another microphone chosen: `chosen` is `Settings.input`, which is what the engine was asked to use).
 */
export function recordingPlan(input: InputInfo | null, armed: Record<string, InputGroup[]>, chosen: string | null): InputGroup[] {
  if (!input || input.uid !== chosen || !multiOffered(input)) return [];
  return cleanGroups(armed[input.uid], inputCount(input));
}

/** One file of a finished recording: its path and the inputs it holds, counted from 0. `channels` is empty for a recording of the one input the phone gave. */
export interface RecordedInput {
  path: string;
  channels: number[];
}

/** What a finished recording is made of: every file the engine wrote, or the one file of a recording from a single input. */
export function recordedInputs(result: { path: string; inputs?: readonly RecordedInput[] }): RecordedInput[] {
  return result.inputs && result.inputs.length > 0 ? [...result.inputs] : [{ path: result.path, channels: [] }];
}

/** The inputs the engine recorded, as groups (none for a recording of the one input the phone gave). */
export function groupsRecorded(result: { path: string; inputs?: readonly RecordedInput[] }): InputGroup[] {
  return recordedInputs(result)
    .map((r) => r.channels)
    .filter((c) => c.length > 0);
}

/** Where one file of a recording goes. */
export interface InputTarget {
  /** The first file goes on the track the recording was started on (or a new one); the others each on a track of their own, named `track`. */
  track: { kind: 'chosen' } | { kind: 'named'; name: string };
  /** "Input 2", to tell the files of one recording apart; null when it is the only file. */
  label: string | null;
}

/** A finished recording split into one result per file, each with where it goes: the same first-sample time and length, so `placeRecording` lines them all up. */
export function eachInput<R extends { path: string; inputs?: readonly RecordedInput[] }>(result: R): { result: R; target: InputTarget }[] {
  const files = recordedInputs(result);
  return files.map((file, i) => {
    const label = files.length > 1 && file.channels.length > 0 ? groupLabel(file.channels) : null;
    const track: InputTarget['track'] = i === 0 || !label ? { kind: 'chosen' } : { kind: 'named', name: label };
    return { result: { ...result, path: file.path, inputs: [file] }, target: { track, label } };
  });
}

/** The track already named for an input (the name is what ties a second recording's "Input 2" to the first's), or null. */
export function trackForInput(tracks: readonly { id: string; name: string }[], name: string): string | null {
  return tracks.find((t) => t.name === name)?.id ?? null;
}

/** A take's name for one input: "Take 4, Input 2", or just the name when it is the only file. */
export function inputTakeName(name: string, target: InputTarget): string {
  return target.label ? `${name}, ${target.label}` : name;
}

/**
 * Whether a finished recording is turned up (`louderRecording`): only one from the phone's own input. An interface's inputs keep the
 * level set on the interface, so the inputs of one take stay in balance, and so does the guitar's (the Guitar tab): its amp distorts
 * more the louder it's played into, so turned up it wouldn't sound as it did while it was played.
 */
export function boostable(result: { path: string; inputs?: readonly RecordedInput[]; guitar?: boolean }): boolean {
  return !result.guitar && groupsRecorded(result).length === 0;
}

/**
 * What to say when the interface didn't send every armed input, or null when it did. `got` is what the
 * engine reports having recorded (empty when it fell back to the one input the phone gave).
 */
export function missedInputsMessage(asked: readonly InputGroup[], got: readonly InputGroup[]): string | null {
  if (asked.length === 0) return null;
  if (got.length === 0) return "The interface didn't send separate inputs, so this is recorded from one input only.";
  const missed = asked.filter((a) => !got.some((g) => sameGroup(g, a)));
  if (missed.length === 0) return null;
  const names = missed.map(groupLabel);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return names.length === 1 ? `The interface didn't send ${list}, so it isn't recorded.` : `The interface didn't send ${list}, so they aren't recorded.`;
}

/** The meters while recording several inputs: a label, a short one to fit under a narrow bar ("1", or "3+4" for a pair), and a level for each (none for a recording of one input). */
export function inputMeters(labels: readonly string[], levels: readonly number[]): { label: string; short: string; level: number }[] {
  if (labels.length < 2) return [];
  return labels.map((label, i) => ({ label, short: label.replace(/^Inputs? /, '').replace(' and ', '+'), level: levels[i] ?? 0 }));
}
