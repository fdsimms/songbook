import type { DrumRow, Drums, DrumSound } from './types';

/**
 * A Drums track's rows: which are in the grid, and each one's own settings (its note on another app's drums,
 * mute, solo and loudness), with the loudness a hit has as a MIDI velocity, 1 to 127. What a row's hits come
 * to is `drumHits` (src/core/drums.ts); adding, removing and moving rows is src/core/drumTracks.ts.
 */

/** Every row there can be, in the order the grid lists them. */
export const DRUM_SOUNDS: readonly DrumSound[] = ['kick', 'snare', 'clap', 'hat', 'openHat', 'tom', 'crash', 'tambourine', 'shaker', 'sleighBells'];

export const DRUM_SOUND_LABEL: Record<DrumSound, string> = {
  kick: 'Kick',
  snare: 'Snare',
  clap: 'Clap',
  hat: 'Hat',
  openHat: 'Open hat',
  tom: 'Tom',
  crash: 'Crash',
  tambourine: 'Tambourine',
  shaker: 'Shaker',
  sleighBells: 'Sleigh bells',
};

/** The rows a Drums track starts with; the rest are added with Add a sound. */
export const STARTING_ROWS: readonly DrumSound[] = ['kick', 'snare', 'clap', 'hat', 'openHat', 'tom'];

// ==== Notes ====

/**
 * The note each row plays on another app's drums until another is chosen: where General MIDI puts the sound,
 * which most drum apps follow. Shaker (82) and sleigh bells (83, "jingle bell") are from General MIDI 2 and
 * Roland's drum map, so fewer apps have them.
 */
export const STANDARD_NOTE: Record<DrumSound, number> = { kick: 36, snare: 38, clap: 39, hat: 42, openHat: 46, tom: 45, crash: 49, tambourine: 54, shaker: 82, sleighBells: 83 };

/** Other notes a drum pad may send for a sound, for playing Tinpan's own kit from one. */
const ALSO: Partial<Record<DrumSound, readonly number[]>> = { kick: [35], snare: [40], hat: [44], tom: [41, 43, 47, 48, 50], crash: [57], shaker: [69, 70] };

export const LOWEST_NOTE = 0;
export const HIGHEST_NOTE = 127;

/** What General MIDI calls each drum note, in the words Tinpan uses for the ones it has. */
const NOTE_NAMES: Record<number, string> = {
  27: 'High Q', 28: 'Slap', 29: 'Scratch', 30: 'Scratch 2', 31: 'Sticks', 32: 'Square click', 33: 'Click', 34: 'Bell click',
  35: 'Kick 2', 36: 'Kick', 37: 'Side stick', 38: 'Snare', 39: 'Clap', 40: 'Snare 2', 41: 'Floor tom', 42: 'Hat', 43: 'Floor tom 2', 44: 'Pedal hat',
  45: 'Low tom', 46: 'Open hat', 47: 'Mid tom', 48: 'Mid tom 2', 49: 'Crash', 50: 'High tom', 51: 'Ride', 52: 'China', 53: 'Ride bell', 54: 'Tambourine',
  55: 'Splash', 56: 'Cowbell', 57: 'Crash 2', 58: 'Vibraslap', 59: 'Ride 2', 60: 'High bongo', 61: 'Low bongo', 62: 'Muted conga', 63: 'High conga',
  64: 'Low conga', 65: 'High timbale', 66: 'Low timbale', 67: 'High agogo', 68: 'Low agogo', 69: 'Cabasa', 70: 'Maracas', 71: 'Whistle', 72: 'Long whistle',
  73: 'Guiro', 74: 'Long guiro', 75: 'Claves', 76: 'High block', 77: 'Low block', 78: 'Muted cuica', 79: 'Cuica', 80: 'Muted triangle', 81: 'Triangle',
  82: 'Shaker', 83: 'Sleigh bells', 84: 'Bell tree', 85: 'Castanets', 86: 'Muted surdo', 87: 'Surdo',
};

/** The usual name of a drum note, or null where there is none. */
export function drumNoteName(note: number): string | null {
  return NOTE_NAMES[note] ?? null;
}

/** Pads shown at once when choosing a note, four by four as drum pads are, and the note the middle bank starts on: 36, the usual first pad. */
export const BANK_SIZE = 16;
const FIRST_PAD = 36;

/** The banks of pads there are, by their first note. The lowest and highest are cut to the notes there are. */
export function padBanks(): { from: number; to: number }[] {
  const banks: { from: number; to: number }[] = [];
  for (let from = FIRST_PAD - BANK_SIZE * Math.ceil(FIRST_PAD / BANK_SIZE); from <= HIGHEST_NOTE; from += BANK_SIZE) banks.push({ from: Math.max(LOWEST_NOTE, from), to: Math.min(HIGHEST_NOTE, from + BANK_SIZE - 1) });
  return banks;
}

/** The bank `note` is in. */
export function bankOf(note: number): number {
  return padBanks().findIndex((b) => note >= b.from && note <= b.to);
}

/** A bank's notes as pads lie: the lowest four along the bottom. */
export function padRows(bank: { from: number; to: number }): number[][] {
  const rows: number[][] = [];
  for (let n = bank.from; n <= bank.to; n += 4) rows.unshift(Array.from({ length: Math.min(4, bank.to - n + 1) }, (_, i) => n + i));
  return rows;
}

export function noteOf(drums: Pick<Drums, 'rows'>, sound: DrumSound): number {
  return drums.rows?.[sound]?.note ?? STANDARD_NOTE[sound];
}

/**
 * The row a note from a MIDI pad is, or null when it's none of `shown`. On another app's drums (`exact`) only a
 * row's own note counts, since that's what is heard; Tinpan's kit also takes the other notes a pad may send.
 */
export function soundOfNote(drums: Pick<Drums, 'rows'>, shown: readonly DrumSound[], note: number, exact: boolean): DrumSound | null {
  if (exact) return shown.find((s) => noteOf(drums, s) === note) ?? null;
  return shown.find((s) => STANDARD_NOTE[s] === note) ?? shown.find((s) => ALSO[s]?.includes(note)) ?? null;
}

// ==== Mute, solo and loudness ====

export const LEAST_ROW_DB = -24;
export const MOST_ROW_DB = 6;

/** Whether a row's hits play: not muted, and when any row is soloed, one that is. */
export function rowHeard(drums: Pick<Drums, 'rows'>, sound: DrumSound): boolean {
  const row = drums.rows?.[sound];
  return anySolo(drums) ? !!row?.solo : !row?.muted;
}

/** Whether a row is soloed, which also silences the 808. */
export function anySolo(drums: Pick<Drums, 'rows'>): boolean {
  return Object.values(drums.rows ?? {}).some((r) => r?.solo);
}

export function rowDb(drums: Pick<Drums, 'rows'>, sound: DrumSound): number {
  return drums.rows?.[sound]?.db ?? 0;
}

/** How loud a row plays against its hits: 1 as they are. */
export function rowGain(drums: Pick<Drums, 'rows'>, sound: DrumSound): number {
  return Math.pow(10, rowDb(drums, sound) / 20);
}

// ==== A hit's loudness ====

/** The softest and hardest a hit can be, as MIDI counts it. */
export const SOFTEST = 1;
export const HARDEST = 127;

/** How hard a plain hit and a louder one are. */
export const HIT_VELOCITY = { 1: 88, 2: 120 } as const;

/** How loud a plain hit is against a louder one: a little over half. */
export const PLAIN_GAIN = 0.55;

/** The curve through both, so a hit's loudness changes evenly with its velocity: close to MIDI's own usual square. */
const CURVE = Math.log(PLAIN_GAIN) / Math.log(HIT_VELOCITY[1] / HIT_VELOCITY[2]);

export function clampVelocity(v: number): number {
  return Number.isFinite(v) ? Math.min(HARDEST, Math.max(SOFTEST, Math.round(v))) : HIT_VELOCITY[1];
}

/** How loud a hit of `velocity` is, where a louder hit is 1. */
export function velocityLoudness(velocity: number): number {
  return Math.pow(clampVelocity(velocity) / HIT_VELOCITY[2], CURVE);
}

/** The velocity that's `gain` loud: `velocityLoudness` the other way, held to what MIDI has. */
export function loudnessVelocity(gain: number): number {
  return gain > 0 ? clampVelocity(HIT_VELOCITY[2] * Math.pow(gain, 1 / CURVE)) : SOFTEST;
}

/** Whether a velocity counts as a louder hit: nearer to one than to a plain hit. */
export function levelOfVelocity(velocity: number): 1 | 2 {
  return velocity >= (HIT_VELOCITY[1] + HIT_VELOCITY[2]) / 2 ? 2 : 1;
}

/** How much of its square a hit takes in the grid, across and down, 0 to 1: all of it for a loud hit, about half for a plain one, and less the softer it is. */
export function hitSize(velocity: number): number {
  const v = clampVelocity(velocity);
  if (v >= HIT_VELOCITY[2]) return 1;
  if (v <= HIT_VELOCITY[1]) return 0.3 + 0.22 * (v / HIT_VELOCITY[1]);
  return 0.52 + (0.48 * (v - HIT_VELOCITY[1])) / (HIT_VELOCITY[2] - HIT_VELOCITY[1]);
}

// ==== Kept in the song ====

/** A row's settings as they're kept: only what differs from how a row starts, or null when nothing does. */
export function rowFields(row: DrumRow, sound: DrumSound): DrumRow | null {
  const out: DrumRow = {};
  if (typeof row.note === 'number' && Number.isInteger(row.note) && row.note >= LOWEST_NOTE && row.note <= HIGHEST_NOTE && row.note !== STANDARD_NOTE[sound]) out.note = row.note;
  if (row.muted === true) out.muted = true;
  if (row.solo === true) out.solo = true;
  const db = typeof row.db === 'number' && Number.isFinite(row.db) ? Math.round(Math.min(MOST_ROW_DB, Math.max(LEAST_ROW_DB, row.db)) * 2) / 2 : 0;
  if (db !== 0) out.db = db;
  if (typeof row.shown === 'boolean' && row.shown !== STARTING_ROWS.includes(sound)) out.shown = row.shown;
  return Object.keys(out).length > 0 ? out : null;
}

/** The rows' settings as read from a song file or after a change; absent when every row is as it starts. */
export function rowsField(v: unknown): Pick<Drums, 'rows'> {
  if (!v || typeof v !== 'object') return {};
  const rows: NonNullable<Drums['rows']> = {};
  for (const sound of DRUM_SOUNDS) {
    const row = (v as Record<string, unknown>)[sound];
    const kept = row && typeof row === 'object' ? rowFields(row as DrumRow, sound) : null;
    if (kept) rows[sound] = kept;
  }
  return Object.keys(rows).length > 0 ? { rows } : {};
}
