import { PLUCKED, ampNumbers, stage } from './amp';
import { bitDepth, holdSamples } from './bitcrusher';
import type { EffectStep } from './effectOrder';
import { COMPRESSION_LOWEST, GATE_HIGHEST, GATE_LOWEST, MAKEUP_MOST, REVERB_LONGEST, REVERB_MOST_WAIT, SWEEP_BARS, SWEEP_DEPTH, compressionMakeup, compressionThreshold, distortionGroupOf } from './effects';
import { EQ_HIGHEST, EQ_LOWEST, EQ_RANGE, eqResponse, sliderToPitch } from './eq';
import { CHORUS_SPEEDS, PHASER_BARS, TREMOLO_BEATS, cycleAt, tremoloGain } from './modulation';
import { SPECTRUM_FREQS, type Spectrum } from './spectrum';
import type { Eq, TrackEffects } from './types';
import { spreadOf } from './width';

/**
 * The picture on an effect's card (src/ui/song/EffectCard.tsx): what the effect does to a sound, drawn from its
 * settings so it changes as a knob turns. The sound is a made-up phrase, the same on every card, not the track's
 * own, except behind an EQ, where the bars are how loud each pitch is in the track (`spectrumBars`). Loudness is drawn as the app's rounded
 * bars, like a clip's, and a wave or a filter as a line.
 *
 * Each layer is an SVG path: `faint` is what the effect takes away or adds, `solid` what's left of the sound, `line`
 * the wave or curve it makes, `dashed` where that was before, a level it works from, or an amp's tone knobs, and `fill` under a curve.
 */
export interface EffectPicture {
  faint: string;
  solid: string;
  line: string;
  dashed: string;
  fill: string;
  /** How dark `faint` is, 0 to 1: a darker reverb is drawn darker. */
  faintness: number;
}

/** From one bar to the next, and the room a bar's rounded ends need. */
export const PICTURE_STEP = 9;
const EDGE = 3;

/** The same number between 0 and 1 for the same `i`, so the phrase never changes. */
function pick(i: number): number {
  const v = Math.sin(i * 127.1 + 3.7) * 43758.5453;
  return v - Math.floor(v);
}

/** How loud the made-up phrase is at `u`: words that swell and stop, with a breath between some of them. */
function phrase(u: number): number {
  const word = Math.floor(u * 5);
  const f = u * 5 - word;
  if (pick(word + 40) < 0.16) return 0.1;
  return 0.2 + (0.35 + 0.62 * pick(word + 7)) * Math.pow(Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, f))), 0.7);
}

/** The phrase as bar `i` of a picture. */
const bar = (i: number) => phrase(8.05 + i * 0.11);
const unit = (v: number) => Math.min(1, Math.max(0, v));
const n1 = (v: number) => v.toFixed(1);

/** `effect` as `effects` has it, `w` by `h` points. `pan` moves the width's picture as the track is moved. */
export function effectPicture(effects: TrackEffects, effect: EffectStep, w: number, h: number, pan = 0): EffectPicture {
  const p: EffectPicture = { faint: '', solid: '', line: '', dashed: '', fill: '', faintness: 0.3 };
  const count = Math.max(1, Math.floor(w / PICTURE_STEP));
  const y = (v: number) => h - EDGE - v * (h - 2 * EDGE - 1);
  const x = (i: number) => n1((i + 0.5) * PICTURE_STEP);
  /** A bar standing on the floor, and a piece of one from `a` up to `b`. */
  const up = (i: number, v: number) => `M${x(i)} ${n1(h - EDGE)}V${n1(y(Math.max(0.01, unit(v))))}`;
  const piece = (i: number, a: number, b: number) => `M${x(i)} ${n1(y(a))}V${n1(y(b))}`;
  const curve = (f: (at: number) => number, points = 72) => Array.from({ length: points + 1 }, (_, i) => `${i ? 'L' : 'M'}${n1(2 + (i / points) * (w - 4))} ${n1(Math.min(h - 2, Math.max(2, f(i / points))))}`).join('');
  const level = (v: number) => `M2 ${n1(y(v))}H${n1(w - 2)}`;
  const under = (line: string) => `${line}L${n1(w - 2)} ${h}L2 ${h}Z`;
  const wave = (at: number, cycles: number) => Math.sin(at * Math.PI * 2 * cycles);
  switch (effect) {
    case 'eq': {
      // No made-up bars behind it: here they'd read as the track's own spectrum.
      p.dashed = `M2 ${n1(h / 2)}H${n1(w - 2)}`;
      p.line = eqCurve(effects.eq, w, h);
      p.fill = p.line ? under(p.line) : '';
      return p;
    }
    case 'gate': {
      const at = 0.1 + unit((effects.gate.below - GATE_LOWEST) / (GATE_HIGHEST - GATE_LOWEST)) * 0.55;
      for (let i = 0; i < count; i++) {
        const v = bar(i) * 0.95;
        if (v < at) p.faint += up(i, v);
        else p.solid += up(i, v);
      }
      p.dashed = level(at);
      return p;
    }
    case 'compression': {
      const comp = effects.compression;
      const at = 0.12 + (1 - unit(compressionThreshold(comp) / COMPRESSION_LOWEST)) * 0.8;
      const squeezed = 0.2 + 0.75 * unit(comp.amount);
      const turnedUp = unit(compressionMakeup(comp) / MAKEUP_MOST) * 0.4;
      for (let i = 0; i < count; i++) {
        const v = Math.min(1, bar(i) * 1.06);
        const left = Math.min(1, (v > at ? at + (v - at) * (1 - squeezed) : v) + (v > 0.12 ? turnedUp * v : 0));
        p.solid += up(i, left);
        if (v > left + 0.05) p.faint += piece(i, left + 0.055, v);
      }
      p.dashed = level(at);
      return p;
    }
    case 'deEsser': {
      // Every seventh and eighth bar is an "s": taller, and what it turns down.
      for (let i = 0; i < count; i++) {
        const s = i % 7 === 2 || i % 7 === 3;
        const v = s ? 0.72 + 0.25 * pick(i) : bar(i) * 0.7;
        const left = s ? v * (1 - 0.75 * unit(effects.deEsser.amount)) : v;
        p.solid += up(i, left);
        if (s && v > left + 0.07) p.faint += piece(i, left + 0.07, v);
      }
      return p;
    }
    case 'transientShaper': {
      const { attack, sustain } = effects.transientShaper;
      const hit = Math.max(4, Math.ceil(count / Math.max(1, Math.round(w / 100))));
      for (let i = 0; i < count; i++) {
        const j = i % hit;
        const v = j === 0 ? 0.62 : 0.5 * Math.exp(-j * 0.28);
        const left = unit(j === 0 ? v * (1 + attack * 0.6) : v * (1 + sustain * 0.7));
        p.solid += up(i, left);
        if (v > left + 0.05) p.faint += piece(i, left + 0.06, v);
      }
      return p;
    }
    case 'reverb': {
      const { amount, length, wait, tone } = effects.reverb;
      const notes = [0.5, 0.95, 0.82, 0.6].slice(0, Math.max(2, Math.min(4, Math.floor(count / 4))));
      notes.forEach((v, i) => (p.solid += up(i, v)));
      const from = notes.length + (wait / REVERB_MOST_WAIT) * 4;
      for (let i = 0; from + i < count - 0.2; i++) {
        const v = Math.pow(unit(amount), 0.55) * 1.15 * Math.exp((-i * 0.5) / (0.35 + (length / REVERB_LONGEST) * 12)) * (0.8 + 0.3 * pick(i + 3));
        if (v > 0.012) p.faint += up(from + i, v);
      }
      p.faintness = 0.6 - 0.4 * unit(tone);
      return p;
    }
    case 'echo': {
      const { beats, repeats, amount } = effects.echo;
      const gap = 3 + Math.round(beats * 5);
      for (let r = 0; r * gap < count; r++) {
        const v = r === 0 ? 1 : Math.pow(unit(amount), 0.5) * Math.pow(0.35 + unit(repeats) * 0.55, r - 1) * 0.85;
        if (v < 0.05) break;
        [0.55, 0.98, 0.66].forEach((q, i) => {
          if (r * gap + i >= count) return;
          if (r === 0) p.solid += up(i, q);
          else p.faint += up(r * gap + i, q * v);
        });
      }
      return p;
    }
    case 'saturation': {
      const drive = 1 + unit(effects.saturation.amount) * 4;
      p.dashed = curve((at) => h / 2 - wave(at, 3) * h * 0.44);
      p.line = curve((at) => h / 2 - (Math.tanh(wave(at, 3) * drive) / Math.tanh(drive)) * h * 0.34);
      return p;
    }
    case 'distortion': {
      const { kind, amount } = effects.distortion;
      const group = distortionGroupOf(kind);
      const limit = 0.95 - unit(amount) * 0.75;
      const clip = (v: number) => Math.min(limit, Math.max(-limit, v * 1.6)) / limit;
      // Each family of sounds breaks the wave its own way: steps, dropouts, an octave, a second copy, or cut flat.
      const broken = (at: number) => {
        const v = clip(wave(at, 3));
        if (group === 'lofi') return Math.round(v * (6 - 4 * unit(amount))) / (6 - 4 * unit(amount));
        if (group === 'broken') return pick(Math.floor(at * 24)) < unit(amount) * 0.45 ? 0 : v;
        if (group === 'voice') return v * (1 - 0.5 * unit(amount) * (0.5 + 0.5 * wave(at, 14)));
        if (group === 'echo') return v * (0.35 + 0.65 * Math.pow(1 - ((at * 3) % 1), 0.6));
        if (group === 'drums') return v * Math.pow(1 - ((at * 1.5) % 1) * 0.75, 1.2);
        return v;
      };
      p.dashed = curve((at) => h / 2 - wave(at, 3) * h * 0.44);
      p.line = curve((at) => h / 2 - broken(at) * h * 0.36, 160);
      return p;
    }
    case 'amp': {
      // A plucked note through the amp's first curve, as far as Drive pushes it and as tall as Volume makes it, with
      // what the tone knobs turn up and down as a curve over it, low to high.
      const n = ampNumbers(effects.amp);
      const gain = Math.pow(10, (n.firstDb + n.secondDb) / 20) * PLUCKED;
      const loudest = Math.max(stage(gain, n.firstBias), -stage(-gain, n.firstBias));
      const tall = h * (0.12 + 0.3 * unit(effects.amp.volume));
      p.line = curve((at) => h / 2 - (stage(wave(at, 4) * Math.exp(-at * 1.6) * gain, n.firstBias) / loudest) * tall, 160);
      p.dashed = eqCurve({ on: true, lowCut: false, bands: [{ kind: 'low', on: true, at: n.bassAt, db: n.bassDb, width: 1 }, { kind: 'bell', on: true, at: n.midAt, db: n.midDb, width: 1.8 }, { kind: 'high', on: true, at: n.trebleAt, db: n.trebleDb, width: 1 }] }, w, h);
      return p;
    }
    case 'bitcrusher': {
      const { crush, rate, amount } = effects.bitcrusher;
      const levels = Math.max(2, Math.round((bitDepth(crush) - 2) * 0.55));
      const steps = Math.max(6, Math.round(30 - holdSamples(rate) * 0.9));
      const mix = unit(amount);
      const at = (i: number) => {
        const v = Math.sin(((i + 0.5) / steps) * Math.PI * 4);
        return n1(h / 2 - (v * (1 - mix) + (Math.round(v * levels) / levels) * mix) * h * 0.4);
      };
      for (let i = 0; i < steps; i++) p.line += `${i ? `V${at(i)}` : `M${n1(2)} ${at(0)}`}H${n1(2 + ((i + 1) / steps) * (w - 4))}`;
      p.dashed = curve((a) => h / 2 - wave(a, 2) * h * 0.4);
      return p;
    }
    case 'autoWah': {
      const { sensitivity, resonance, direction, amount } = effects.autoWah;
      const peak = (center: number) => (at: number) => h * 0.82 - (0.2 + 0.65 * unit(resonance)) * (0.25 + 0.75 * unit(amount)) * Math.exp(-(((at - center) / 0.1) ** 2)) * h * 0.8 + (at > center ? (at - center) * h * 0.14 : 0);
      const far = 0.12 + unit(sensitivity) * 0.5;
      const [from, to] = direction === 'up' ? [0.2, 0.2 + far] : [0.82, 0.82 - far];
      p.dashed = curve(peak(from));
      p.line = curve(peak(to));
      return p;
    }
    case 'chorus': {
      const { amount, speed } = effects.chorus;
      const drift = 0.25 + 0.9 * unit(amount);
      const cycles = 3 - CHORUS_SPEEDS.indexOf(speed) * 0.5;
      const copy = (way: number) => curve((at) => h / 2 - Math.sin(at * Math.PI * 2 * cycles + way * drift) * h * 0.26 + way * h * 0.13);
      p.line = curve((at) => h / 2 - wave(at, cycles) * h * 0.26);
      p.dashed = copy(-1) + copy(1);
      return p;
    }
    case 'doubler': {
      const { amount, spread } = effects.doubler;
      // The part above, its second take under it, or one a side.
      const [middle, reach] = spread ? [0.5, 0.18] : [0.52, 0.42];
      for (let i = 0; i < count; i++) {
        const v = bar(i);
        const second = phrase(8.05 + i * 0.11 - 0.06) * (0.25 + 0.75 * unit(amount));
        if (spread) {
          p.solid += piece(i, middle - v * reach, middle + v * reach);
          p.faint += piece(i, middle + reach + 0.06, middle + reach + 0.06 + second * 0.22) + piece(i, middle - reach - 0.06, middle - reach - 0.06 - second * 0.22);
        } else {
          p.solid += piece(i, middle + 0.02, middle + 0.02 + v * reach);
          p.faint += piece(i, middle - 0.08, middle - 0.08 - second * reach);
        }
      }
      return p;
    }
    case 'tremolo': {
      const { amount, beats, choppy } = effects.tremolo;
      const cycles = [8, 5, 3, 2][Math.max(0, TREMOLO_BEATS.indexOf(beats))];
      for (let i = 0; i < count; i++) {
        const v = 0.9;
        const left = v * tremoloGain(1 - cycleAt(i / count, 1 / cycles), amount, choppy);
        p.solid += up(i, Math.max(0.05, left));
        if (v > left + 0.08) p.faint += piece(i, Math.max(0.05, left) + 0.06, v);
      }
      return p;
    }
    case 'phaser': {
      const { amount, bars } = effects.phaser;
      const notches = [5, 4, 3, 2][Math.max(0, PHASER_BARS.indexOf(bars))];
      p.line = curve((at) => h * 0.2 + Math.pow(Math.abs(Math.cos(at * Math.PI * notches)), 10) * h * 0.76 * unit(amount), 160);
      return p;
    }
    case 'filter': {
      const { brightness, resonance, sweep } = effects.filter;
      const open = (cut: number) => (at: number) => h * 0.42 - unit(resonance) * h * 0.34 * Math.exp(-(((at - cut) / 0.06) ** 2)) + (at > cut ? Math.pow((at - cut) * 4.2, 1.6) * h * 0.5 : 0);
      const cut = 0.15 + unit(brightness) * 0.75;
      p.line = curve(open(cut), 100);
      p.fill = under(p.line);
      // How far down it sweeps, drawn where it turns back.
      if (sweep > 0 && SWEEP_BARS.includes(sweep)) p.dashed = curve(open(Math.max(0.08, cut - SWEEP_DEPTH * 0.12)), 100);
      return p;
    }
    case 'width': {
      const { left, right } = spreadOf(effects.width.amount, pan);
      const floor = h - 6;
      const at = (v: number) => n1(4 + v * (w - 8));
      const fan = (a: number, b: number) => `M${n1(w / 2)} ${n1(floor)}L${at(a)} 8M${n1(w / 2)} ${n1(floor)}L${at(b)} 8`;
      const usual = spreadOf(1, pan);
      p.fill = `M${n1(w / 2)} ${n1(floor)}L${at(left)} 8H${at(right)}Z`;
      p.line = fan(left, right);
      p.dashed = fan(usual.left, usual.right);
      return p;
    }
  }
}

/** The EQ's own curve, `w` by `h`: boosts above the middle, cuts below. */
export function eqCurve(eq: Eq, w: number, h: number, points = 110): string {
  if (w <= 4 || h <= 0) return '';
  const inside = h / 2 - 8;
  return Array.from({ length: points + 1 }, (_, i) => {
    const hz = Math.min(EQ_HIGHEST, Math.max(EQ_LOWEST, sliderToPitch(i / points)));
    const y = Math.min(h - 3, Math.max(3, h / 2 - (eqResponse(eq, hz) / EQ_RANGE) * inside));
    return `${i ? 'L' : 'M'}${n1(2 + (i / points) * (w - 4))} ${n1(y)}`;
  }).join('');
}

/** How much of a spectrum shows below its loudest pitch, in dB. */
const SPECTRUM_SPAN = 60;

/** How loud each pitch is, as bars standing on the floor of an EQ's picture, `w` by `h`, on the curve's own scale. */
export function spectrumBars(spectrum: Spectrum | null, w: number, h: number): string {
  if (!spectrum || w <= 4 || h <= 0) return '';
  const count = Math.max(1, Math.floor(w / PICTURE_STEP));
  const loudest = Math.max(...spectrum.map((v) => v ?? -Infinity));
  if (!Number.isFinite(loudest)) return '';
  let out = '';
  for (let i = 0; i < count; i++) {
    const from = EQ_LOWEST * Math.pow(EQ_HIGHEST / EQ_LOWEST, i / count);
    const to = EQ_LOWEST * Math.pow(EQ_HIGHEST / EQ_LOWEST, (i + 1) / count);
    // The loudest pitch it covers, or the nearest one where it covers none.
    let db: number | null = null;
    let near = 0;
    for (let k = 0; k < SPECTRUM_FREQS.length; k++) {
      const f = SPECTRUM_FREQS[k];
      if (f < to) near = k;
      if (f >= from && f < to && spectrum[k] !== null) db = Math.max(db ?? -Infinity, spectrum[k]!);
    }
    db ??= spectrum[near];
    if (db === null || db <= loudest - SPECTRUM_SPAN) continue;
    const tall = ((db - loudest + SPECTRUM_SPAN) / SPECTRUM_SPAN) * (h - 2 * EDGE - 8);
    out += `M${n1((i + 0.5) * PICTURE_STEP)} ${n1(h - EDGE)}V${n1(h - EDGE - Math.max(0.5, tall))}`;
  }
  return out;
}
