/**
 * Where the sound goes, and what playing does when that changes. iOS stops the engine whenever the
 * output changes (AirPlay or Bluetooth connecting, headphones in or out); modules/song-audio reports it
 * as `onStopped` with reason 'route' and the output before and after (`OutputChange`), and this decides
 * whether what was playing starts again on the new one.
 */

/** Every kind of output the engine reports, in the order Settings, Recording delay lists them. */
export const OUTPUT_KINDS = ['speaker', 'wired', 'usb', 'bluetooth', 'airplay', 'other'] as const;

/** The kind of output the sound was going to, as the engine reports it. Each has its own recording delay (`Settings.extraDelay`). */
export type OutputKind = (typeof OUTPUT_KINDS)[number];

/** A kind the engine reported, or read back from settings, as one of `OUTPUT_KINDS`: anything else (an older or newer engine's name) is 'other'. */
export function outputKindOf(raw: unknown): OutputKind {
  return (OUTPUT_KINDS as readonly unknown[]).includes(raw) ? (raw as OutputKind) : 'other';
}

/** What Settings calls each kind of output. */
export const OUTPUT_LABEL: Record<OutputKind, string> = {
  speaker: 'Speaker',
  wired: 'Wired headphones',
  usb: 'USB audio interface',
  bluetooth: 'Bluetooth headphones',
  airplay: 'AirPlay',
  other: 'Other outputs',
};

/** What Settings calls an output the engine reported, "Other outputs" for one it doesn't know. */
export function outputLabel(raw: unknown): string {
  return OUTPUT_LABEL[outputKindOf(raw)];
}

/** The extra recording delay set or measured for an output (`Settings.extraDelay`), the one for other outputs where the kind isn't known. */
export function extraDelayFor(extraDelay: Partial<Record<OutputKind, number>>, raw: unknown): number {
  const v = extraDelay[outputKindOf(raw)];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** The output before and after a change; either is missing where the engine couldn't tell. */
export interface OutputChange {
  from?: OutputKind;
  to?: OutputKind;
}

/**
 * How many times playing may go on by itself within `PLAYS_ON_WINDOW_MS` before the next change stops
 * it. An AirPlay speaker can change the output more than once while it connects, but one that keeps
 * connecting and dropping would otherwise start and stop playback over and over.
 */
export const PLAYS_ON_TIMES = 3;
export const PLAYS_ON_WINDOW_MS = 10_000;

/**
 * Whether playback starts again from where it was after the output changed (a recording never does:
 * it's saved instead). It goes on to a speaker or headphones that came along, an AirPlay speaker picked
 * in the list included, so picking one doesn't stop the song. It stays paused when the output it was
 * on went away and the sound fell back to the iPhone's own speaker (headphones unplugged, a Bluetooth
 * or AirPlay speaker turned off), as every iPhone app does, so a song meant for headphones isn't played
 * out loud. `recent` is when playback went on by itself before (ms, any order), and `now` the time now.
 */
export function playsOn(change: OutputChange, recent: number[], now: number): boolean {
  if (recent.filter((t) => now - t < PLAYS_ON_WINDOW_MS).length >= PLAYS_ON_TIMES) return false;
  if (!change.from || !change.to) return false;
  return !(change.to === 'speaker' && change.from !== 'speaker');
}

/** The longest speaker name the AirPlay button shows before it is cut with an ellipsis. */
export const AIRPLAY_NAME_MAX = 18;

/**
 * What the AirPlay button says: the speaker's name while the sound is on one, cut to fit the toolbar,
 * and plain "AirPlay" when it isn't or iOS gave no name.
 */
export function airPlayLabel(report: { airplay: boolean; name: string }): string {
  const name = report.name.trim();
  if (!report.airplay || !name) return 'AirPlay';
  return name.length > AIRPLAY_NAME_MAX ? `${name.slice(0, AIRPLAY_NAME_MAX - 1).trimEnd()}…` : name;
}
