import type { Eq, EqBand, EqBandKind } from './types';

/**
 * The EQ a track has and the whole mix has: a low cut and up to `EQ_MOST_BANDS` bands, each a bell (one
 * spot turned up or down), a low shelf (everything below) or a high shelf (everything above), placed
 * anywhere. A new EQ starts as the three the EQ always had (Bass, Middle, Treble), flat, and an EQ saved
 * before bands is read as those three set as it was, so it sounds the same.
 *
 * The engine's `ToneEq` (SongAudioModule.swift) only sets these numbers on Apple's EQ (`nativeEq`).
 * `eqResponse` draws its curve with the standard filter formulas (RBJ's Audio EQ Cookbook), which are
 * what Apple's EQ is understood to use; that the two match exactly is unconfirmed.
 */

/** The most bands an EQ can have, besides the low cut. */
export const EQ_MOST_BANDS = 8;
/** How far a band turns up or down, in dB. */
export const EQ_RANGE = 18;
/** Where a band can go, in Hz. */
export const EQ_LOWEST = 20;
export const EQ_HIGHEST = 20000;
/** A bell's width, in octaves. */
export const EQ_NARROWEST = 0.1;
export const EQ_WIDEST = 3;
/** Where the low cut is, in Hz. */
export const LOW_CUT_AT = 80;

export const EQ_KINDS: readonly EqBandKind[] = ['bell', 'low', 'high'];
export const EQ_KIND_LABEL: Record<EqBandKind, string> = { bell: 'Bell', low: 'Low shelf', high: 'High shelf' };
export const EQ_KIND_HINT: Record<EqBandKind, string> = {
  bell: 'Turns one spot up or down. Narrow for a ringing note, wide for a gentle change.',
  low: 'Turns everything below this pitch up or down, like Bass.',
  high: 'Turns everything above this pitch up or down, like Treble.',
};

/** The three bands an EQ starts with, flat: where Bass, Middle and Treble always were. */
export const STARTING_BANDS: readonly EqBand[] = [
  { kind: 'low', on: true, at: 200, db: 0, width: 1 },
  { kind: 'bell', on: true, at: 1000, db: 0, width: 1 },
  { kind: 'high', on: true, at: 5000, db: 0, width: 1 },
];

/** Where a band of `kind` starts out, in Hz. */
export function startingPitch(kind: EqBandKind): number {
  return STARTING_BANDS.find((b) => b.kind === kind)!.at;
}

/**
 * A new EQ: off, flat, and without the low cut, so turning it on for one small move changes only that
 * move. A low cut on the whole mix or a kick or bass track takes out what it's there for.
 */
export const DEFAULT_EQ: Eq = { on: false, lowCut: false, bands: [...STARTING_BANDS] };

const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

/**
 * An EQ as read from a song file: anything out of range is brought in, a band that isn't one is dropped.
 * An EQ from before bands (`bass`, `middle` at `middleAt`, `treble`) becomes the starting three set that way.
 */
export function parseEq(raw: unknown): Eq {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const on = r.on === true;
  const savedCut = typeof r.lowCut === 'boolean' ? r.lowCut : DEFAULT_EQ.lowCut;
  // The low cut used to start on, so an EQ nobody touched was saved with it on. An EQ saved without
  // `cutAsChosen` (`markEqs`) that's off with every band flat is one of those, and reads as a new one; one
  // that's on, or saved since, keeps what was saved, so a low cut turned on by hand stays on with the EQ off.
  const untouched = (bands: EqBand[]) => r.cutAsChosen !== true && !on && bands.every((b) => b.db === 0);
  if (!Array.isArray(r.bands)) {
    const db = (v: unknown) => num(v, -12, 12, 0);
    const middleAt = r.middleAt === 300 || r.middleAt === 3000 ? r.middleAt : 1000;
    const [low, bell, high] = STARTING_BANDS;
    const bands = [{ ...low, db: db(r.bass) }, { ...bell, at: middleAt, db: db(r.middle) }, { ...high, db: db(r.treble) }];
    return { on, lowCut: savedCut && !untouched(bands), bands };
  }
  const bands: EqBand[] = [];
  for (const b of r.bands.slice(0, EQ_MOST_BANDS)) {
    if (!b || typeof b !== 'object') continue;
    const o = b as Record<string, unknown>;
    if (!EQ_KINDS.includes(o.kind as EqBandKind)) continue;
    bands.push({
      kind: o.kind as EqBandKind,
      // A band saved before it could be turned off is on.
      on: o.on !== false,
      at: num(o.at, EQ_LOWEST, EQ_HIGHEST, 1000),
      db: num(o.db, -EQ_RANGE, EQ_RANGE, 0),
      width: num(o.width, EQ_NARROWEST, EQ_WIDEST, 1),
    });
  }
  return { on, lowCut: savedCut && !untouched(bands), bands };
}

/**
 * A `JSON.stringify` replacer for a file that holds EQs (a song, a saved sound): writes each one with
 * `cutAsChosen`, which says its `lowCut` is what the person chose rather than the old default (`parseEq`).
 * The EQ in memory never carries it, so reading a file back gives what was written.
 */
export function markEqs(key: string, value: unknown): unknown {
  if (key !== 'eq' || !value || typeof value !== 'object') return value;
  const v = value as Record<string, unknown>;
  return typeof v.lowCut === 'boolean' && Array.isArray(v.bands) ? { ...v, cutAsChosen: true } : value;
}

/** What a band's chip says: Bass and Treble for the shelves, the pitch for a bell. */
export function bandName(band: EqBand): string {
  if (band.kind === 'low') return 'Bass';
  if (band.kind === 'high') return 'Treble';
  return pitchLabel(band.at);
}

/** A pitch rounded as finely as the EQ shows it: to 1 Hz under 100 Hz, 10 Hz under 10 kHz, 100 Hz above. */
export function roundPitch(hz: number): number {
  if (hz < 100) return Math.round(hz);
  if (hz < 10000) return Math.round(hz / 10) * 10;
  return Math.round(hz / 100) * 100;
}

/** A pitch as the EQ shows it: "45 Hz", "420 Hz", "3.15 kHz", "12.5 kHz". */
export function pitchLabel(hz: number): string {
  const r = roundPitch(hz);
  if (r < 1000) return `${r} Hz`;
  return `${(r / 1000).toFixed(2).replace(/\.?0+$/, '')} kHz`;
}

/** What a boost or cut says: "Flat", "+3 dB", "−6 dB". */
export function boostLabel(db: number): string {
  const r = Math.round(db);
  return r === 0 ? 'Flat' : `${r > 0 ? '+' : '−'}${Math.abs(r)} dB`;
}

/** What a bell's width says. */
export function widthLabel(octaves: number): string {
  return octaves < 0.45 ? 'Narrow' : octaves < 1.2 ? 'Medium' : 'Wide';
}

/** A bell's width in octaves as the Q a producer knows from other EQs: 1 octave is Q 1.4. */
export function bandQ(octaves: number): number {
  const r = Math.pow(2, Math.max(0.01, octaves));
  return Math.sqrt(r) / (r - 1);
}

/** What a bell's width says beside its slider: the word, then its Q. */
export function widthReadout(octaves: number): string {
  return `${widthLabel(octaves)}, Q ${bandQ(octaves).toFixed(1)}`;
}

/** The EQ with one more bell, flat, in the middle; unchanged at `EQ_MOST_BANDS`. */
export function withBandAdded(eq: Eq, band: EqBand = { kind: 'bell', on: true, at: 1000, db: 0, width: 1 }): Eq {
  if (eq.bands.length >= EQ_MOST_BANDS) return eq;
  return { ...eq, bands: [...eq.bands, band] };
}

export function withBandChanged(eq: Eq, index: number, changes: Partial<EqBand>): Eq {
  return { ...eq, bands: eq.bands.map((b, i) => (i === index ? { ...b, ...changes } : b)) };
}

export function withBandRemoved(eq: Eq, index: number): Eq {
  return { ...eq, bands: eq.bands.filter((_, i) => i !== index) };
}

/** A pitch as the Pitch slider holds it, 0 to 1 on a log scale from `EQ_LOWEST` to `EQ_HIGHEST`, and back. */
export function pitchToSlider(hz: number): number {
  return Math.log(hz / EQ_LOWEST) / Math.log(EQ_HIGHEST / EQ_LOWEST);
}
export function sliderToPitch(v: number): number {
  // Rounded the way it's shown, so what's saved is what the label said.
  return roundPitch(EQ_LOWEST * Math.pow(EQ_HIGHEST / EQ_LOWEST, Math.min(1, Math.max(0, v))));
}

// ---- The curve ----

/** The rate the curve is drawn at: the engine's, near enough at every pitch the graph shows. */
const CURVE_RATE = 48000;

type Biquad = [number, number, number, number, number, number];

function biquad(kind: EqBandKind | 'cut', at: number, db: number, width: number): Biquad {
  const w0 = (2 * Math.PI * at) / CURVE_RATE;
  const cw = Math.cos(w0);
  const sw = Math.sin(w0);
  const A = Math.pow(10, db / 40);
  if (kind === 'cut') {
    const a = sw / (2 * Math.SQRT1_2);
    return [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + a, -2 * cw, 1 - a];
  }
  if (kind === 'bell') {
    const a = sw * Math.sinh(((Math.LN2 / 2) * width * w0) / sw);
    return [1 + a * A, -2 * cw, 1 - a * A, 1 + a / A, -2 * cw, 1 - a / A];
  }
  // Shelves with a slope of 1, the steepest without a bump.
  const s = 2 * Math.sqrt(A) * (sw / 2) * Math.SQRT2;
  if (kind === 'low') return [A * (A + 1 - (A - 1) * cw + s), 2 * A * (A - 1 - (A + 1) * cw), A * (A + 1 - (A - 1) * cw - s), A + 1 + (A - 1) * cw + s, -2 * (A - 1 + (A + 1) * cw), A + 1 + (A - 1) * cw - s];
  return [A * (A + 1 + (A - 1) * cw + s), -2 * A * (A - 1 + (A + 1) * cw), A * (A + 1 + (A - 1) * cw - s), A + 1 - (A - 1) * cw + s, 2 * (A - 1 - (A + 1) * cw), A + 1 - (A - 1) * cw - s];
}

function gainDb(c: Biquad, hz: number): number {
  const w = (2 * Math.PI * hz) / CURVE_RATE;
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = c[0] + c[1] * c1 + c[2] * c2;
  const ni = -(c[1] * s1 + c[2] * s2);
  const dr = c[3] + c[4] * c1 + c[5] * c2;
  const di = -(c[4] * s1 + c[5] * s2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}

/** The bands that are heard: those turned on. Everything that plays, draws or measures the EQ goes through this. */
export function heardBands(eq: Eq): EqBand[] {
  return eq.bands.filter((b) => b.on);
}

/** How much the EQ turns `hz` up or down, in dB: its bands that are on and low cut together. Flat while it's off. */
export function eqResponse(eq: Eq, hz: number): number {
  if (!eq.on) return 0;
  let db = eq.lowCut ? gainDb(biquad('cut', LOW_CUT_AT, 0, 1), hz) : 0;
  for (const b of heardBands(eq)) if (b.db !== 0) db += gainDb(biquad(b.kind, b.at, b.db, b.width), hz);
  return db;
}

// ---- For the engine ----

/** A band as `ToneEq` takes it: Apple's filter type, Hz, dB and (for a bell) octaves. */
export interface NativeEqBand {
  kind: EqBandKind;
  frequency: number;
  gain: number;
  bandwidth: number;
}

export interface NativeEq {
  eqOn: boolean;
  eqLowCut: boolean;
  /** The bands that are on, at most `EQ_MOST_BANDS`; the engine leaves the rest of its bands out. */
  eqBands: NativeEqBand[];
}

export function nativeEq(eq: Eq, on = eq.on): NativeEq {
  return {
    eqOn: on,
    eqLowCut: eq.lowCut,
    eqBands: heardBands(eq).slice(0, EQ_MOST_BANDS).map((b) => ({ kind: b.kind, frequency: b.at, gain: b.db, bandwidth: b.width })),
  };
}
