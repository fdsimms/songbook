import { AMP_KINDS, AMP_KIND_ABOUT, AMP_KIND_LABEL, AMP_KNOBS, AMP_KNOB_LABEL, type AmpKind } from './amp';
import { bitsLabel, rateLabel } from './bitcrusher';
import { WAH_DIRECTIONS, WAH_DIRECTION_LABEL } from './autoWah';
import { DE_ESS_AT, DE_ESS_HINT } from './deess';
import type { EffectStep } from './effectOrder';
import { EQ_KINDS, EQ_KIND_HINT, EQ_KIND_LABEL, EQ_NARROWEST, EQ_RANGE, EQ_WIDEST, STARTING_BANDS, boostLabel, pitchLabel, pitchToSlider, sliderToPitch, widthLabel, widthReadout, withBandChanged } from './eq';
import {
  ATTACK_LABEL,
  COMPRESSION_ATTACKS,
  COMPRESSION_HIGHEST,
  COMPRESSION_LOWEST,
  COMPRESSION_RELEASES,
  DEFAULT_EFFECTS,
  DISTORTION_GROUPS,
  DISTORTION_LABEL,
  ECHO_BEATS,
  GATE_HIGHEST,
  GATE_LOWEST,
  MAKEUP_MOST,
  RELEASE_LABEL,
  REVERB_KINDS,
  REVERB_LABEL,
  REVERB_LONGEST,
  REVERB_MOST_WAIT,
  REVERB_SHORTEST,
  SWEEP_BARS,
  compressionMakeup,
  compressionThreshold,
  echoTimeLabel,
  filterFrequency,
  frequencyLabel,
  gateLabel,
  makeupLabel,
  repeatsName,
  repeatsReadout,
  reverbLengthLabel,
  reverbSpaceOf,
  reverbToneLabel,
  reverbWaitLabel,
  strength,
  strengthReadout,
  sweepLabel,
  thresholdLabel,
  toneReadout,
  withCompressionAmount,
  withReverbKind,
} from './effects';
import {
  CHORUS_SPEEDS,
  DOUBLER_PLACE_LABEL,
  MODULATION_START,
  PHASER_BARS,
  TREMOLO_BEATS,
  TREMOLO_SHAPE_LABEL,
  chorusSpeedLabel,
  phaserSpeedLabel,
  tremoloSpeedLabel,
} from './modulation';
import { shapeLabel } from './transientShaper';
import type { SummaryTimes } from './trackPanel';
import type { CompressionAttack, CompressionRelease, DeEssAt, DistortionKind, ChorusSpeed, EffectLineKind, Eq, EqBand, EqBandKind, ReverbKind, ReverbSpace, SongEcho, TrackEffects } from './types';
import { DEFAULT_WHOLE_MIX, type WholeMix } from './wholeMix';
import { WIDTH_MOST, widthName } from './width';

/**
 * What an effect's card has on it (src/ui/song/EffectCard.tsx): its knobs, the first of them the one a card
 * on the phone shows while it's shut, and its choices. The card draws them; which there are, what they read
 * and what a turn or a pick changes is here. `T` is the settings they change: a track's effects, or a song
 * reverb's space, which shares the reverb's knobs. The EQ's card is its graph (`EqCard.tsx`), whose knobs are the picked band's (`bandControls`).
 */
export interface CardKnob<T> {
  id: string;
  /** Under the knob, short enough for a card. */
  label: string;
  value: number;
  min: number;
  max: number;
  /** Where the arc starts: the least, or the middle of a knob that goes both ways. */
  from: number;
  /** What it's set to, in full: over the knob as it turns, and read aloud. */
  shown(v: number): string;
  /** The same under the knob, where `shown` has no room ("Medium" for "Medium, 50%"). */
  short?(v: number): string;
  /** How its number can be typed, for a knob that reads as one. */
  typed?: 'percent' | 'db' | 'seconds' | 'ms' | 'loudness';
  /** The line over the song that can set it instead (src/core/lines.ts). */
  line?: EffectLineKind;
  /** It has nothing to change for now (Swing on a grid that can't swing), so it's greyed and doesn't turn. */
  off?: boolean;
  set(v: number): T;
  /** Two quick taps: what the effect starts at. */
  reset(): T;
}

export interface CardChoice<T> {
  id: string;
  label: string;
  /** What the pick does, for the label's mark. */
  about?: string;
  /** Under a heading each, when there are too many to list together (Distortion's sounds). */
  options: { value: string; label: string; under?: string }[];
  value: string;
  /** Its pick says what it is without the label (a reverb's "Plate"), so a narrow card shows only the pick. */
  plain?: true;
  set(value: string): T;
}

export interface EffectControls<T> {
  knobs: CardKnob<T>[];
  choices: CardChoice<T>[];
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** A reverb's space: its length, its wait and its tone, and its kind (`withReverbKind` sets the first and last to suit it). */
export function reverbSpaceControls(space: ReverbSpace): EffectControls<ReverbSpace> {
  const { kind, length, wait, tone } = space;
  const now = { kind, length, wait, tone };
  const start = reverbSpaceOf(kind);
  const setLength = (v: number) => ({ ...now, length: Math.round(v * 10) / 10 });
  const setWait = (v: number) => ({ ...now, wait: Math.round(v * 1000) / 1000 });
  return {
    knobs: [
      { id: 'length', label: 'Length', value: length, min: REVERB_SHORTEST, max: REVERB_LONGEST, from: REVERB_SHORTEST, shown: reverbLengthLabel, typed: 'seconds', set: setLength, reset: () => setLength(start.length) },
      { id: 'wait', label: 'Wait', value: wait, min: 0, max: REVERB_MOST_WAIT, from: 0, shown: reverbWaitLabel, typed: 'ms', set: setWait, reset: () => setWait(start.wait) },
      { id: 'tone', label: 'Tone', value: tone, min: 0, max: 1, from: 0.5, shown: toneReadout, short: reverbToneLabel, set: (v) => ({ ...now, tone: v }), reset: () => ({ ...now, tone: start.tone }) },
    ],
    choices: [{ id: 'kind', label: 'Kind', plain: true, options: REVERB_KINDS.map((k) => ({ value: k, label: REVERB_LABEL[k] })), value: kind, set: (k) => withReverbKind(now, k as ReverbKind) }],
  };
}

/** The song echo's time, repeats and tone. */
export function songEchoControls(echo: SongEcho, start: SongEcho, times: Pick<SummaryTimes, 'bpm' | 'beatUnit'>): EffectControls<SongEcho> {
  return {
    knobs: [
      { id: 'repeats', label: 'Repeats', value: echo.repeats, min: 0, max: 1, from: 0, shown: repeatsReadout, short: repeatsName, set: (repeats) => ({ ...echo, repeats }), reset: () => ({ ...echo, repeats: start.repeats }) },
      { id: 'tone', label: 'Tone', value: echo.tone, min: 0, max: 1, from: 0.5, shown: toneReadout, short: reverbToneLabel, set: (tone) => ({ ...echo, tone }), reset: () => ({ ...echo, tone: start.tone }) },
    ],
    choices: [echoTime(echo.beats, times, (beats) => ({ ...echo, beats }))],
  };
}

function echoTime<T>(beats: number, { bpm, beatUnit }: Pick<SummaryTimes, 'bpm' | 'beatUnit'>, set: (beats: number) => T): CardChoice<T> {
  return { id: 'beats', label: 'Time between echoes', options: ECHO_BEATS.map((b) => ({ value: String(b), label: echoTimeLabel(b, bpm, beatUnit) })), value: String(beats), set: (v) => set(Number(v)) };
}

/** A track's `effect`: everything on its card but the EQ's, which has a graph. */
export function effectControls(e: TrackEffects, effect: EffectStep, times: SummaryTimes): EffectControls<TrackEffects> {
  const { bpm, beatsPerBar, beatUnit } = times;
  const change = <K extends EffectStep>(key: K, changes: Partial<TrackEffects[K]>): TrackEffects => ({ ...e, [key]: { ...e[key], ...changes } });
  /** A knob from 0 to 100%, most of them an effect's amount. */
  const percent = <K extends EffectStep>(key: K, id: keyof TrackEffects[K] & string, label: string, start: number, more?: Partial<CardKnob<TrackEffects>>): CardKnob<TrackEffects> => {
    const set = (v: number) => change(key, { [id]: v } as unknown as Partial<TrackEffects[K]>);
    return { id, label, value: e[key][id] as unknown as number, min: 0, max: 1, from: 0, shown: pct, typed: 'percent', set, reset: () => set(start), ...more };
  };
  const word = (shown: (v: number) => string, short?: (v: number) => string) => ({ shown, short, typed: undefined });
  switch (effect) {
    case 'eq':
      return { knobs: [], choices: [] };
    case 'gate': {
      const set = (v: number) => change('gate', { below: Math.round(v) });
      return { knobs: [{ id: 'below', label: 'Silent below', value: e.gate.below, min: GATE_LOWEST, max: GATE_HIGHEST, from: GATE_LOWEST, shown: gateLabel, typed: 'db', set, reset: () => set(DEFAULT_EFFECTS.gate.below) }], choices: [] };
    }
    case 'compression': {
      const comp = e.compression;
      const put = (compression: TrackEffects['compression']): TrackEffects => ({ ...e, compression });
      // Taken out, Amount sets it again: where it starts, and how far it turns back up.
      const without = (key: 'threshold' | 'makeup') => {
        const rest = { ...comp };
        delete rest[key];
        return put(rest);
      };
      const byHand = comp.makeup !== undefined;
      return {
        knobs: [
          { id: 'amount', label: 'Amount', value: comp.amount, min: 0, max: 1, from: 0, shown: strengthReadout, short: strength, set: (amount) => put(withCompressionAmount(comp, amount)), reset: () => put(withCompressionAmount(comp, DEFAULT_EFFECTS.compression.amount)) },
          { id: 'threshold', label: 'Starts at', value: compressionThreshold(comp), min: COMPRESSION_LOWEST, max: COMPRESSION_HIGHEST, from: COMPRESSION_LOWEST, shown: thresholdLabel, typed: 'db', set: (db) => put({ ...comp, threshold: Math.round(db) }), reset: () => without('threshold') },
          { id: 'makeup', label: 'Turned up', value: compressionMakeup(comp), min: 0, max: MAKEUP_MOST, from: 0, shown: makeupLabel, typed: 'db', set: (db) => put({ ...comp, makeup: Math.round(db * 2) / 2 }), reset: () => without('makeup') },
        ],
        choices: [
          { id: 'attack', label: 'Attack', about: 'How quickly it turns a loud note down. Slow lets the start of each note through, so strums and drums keep their punch.', options: COMPRESSION_ATTACKS.map((a) => ({ value: a, label: ATTACK_LABEL[a] })), value: comp.attack, set: (attack) => put({ ...comp, attack: attack as CompressionAttack }) },
          { id: 'release', label: 'Release', about: 'How quickly it lets go after. Long sounds smoother. Short sounds livelier.', options: COMPRESSION_RELEASES.map((r) => ({ value: r, label: RELEASE_LABEL[r] })), value: comp.release, set: (release) => put({ ...comp, release: release as CompressionRelease }) },
          {
            id: 'turnUp',
            label: 'Turn it back up',
            about: byHand
              ? 'Turns the whole track up by this much after the loud parts are turned down. Moving Amount goes back to turning it up by what it took off.'
              : "Turns the track up by about as much as it turns the loud parts down, so it isn't quieter. Turning the Turned up knob sets it by hand.",
            options: [
              { value: 'auto', label: 'By what it took off' },
              { value: 'hand', label: 'By hand' },
            ],
            value: byHand ? 'hand' : 'auto',
            set: (v) => (v === 'hand' ? put({ ...comp, makeup: compressionMakeup(comp) }) : without('makeup')),
          },
        ],
      };
    }
    case 'deEsser':
      return {
        knobs: [percent('deEsser', 'amount', 'Amount', DEFAULT_EFFECTS.deEsser.amount, word(strengthReadout, strength))],
        choices: [{ id: 'at', label: 'Sounds at', about: DE_ESS_HINT[e.deEsser.at], options: DE_ESS_AT.map((hz) => ({ value: String(hz), label: frequencyLabel(hz) })), value: String(e.deEsser.at), set: (v) => change('deEsser', { at: Number(v) as DeEssAt }) }],
      };
    case 'reverb': {
      const space = reverbSpaceControls(e.reverb);
      const put = (s: ReverbSpace) => change('reverb', s);
      return {
        knobs: [
          percent('reverb', 'amount', 'Amount', DEFAULT_EFFECTS.reverb.amount, { line: 'reverb' }),
          ...space.knobs.map((k) => ({ ...k, set: (v: number) => put(k.set(v)), reset: () => put(k.reset()) })),
        ],
        choices: space.choices.map((ch) => ({ ...ch, set: (v: string) => put(ch.set(v)) })),
      };
    }
    case 'echo':
      return {
        knobs: [percent('echo', 'amount', 'Amount', DEFAULT_EFFECTS.echo.amount, { line: 'echo' }), percent('echo', 'repeats', 'Repeats', DEFAULT_EFFECTS.echo.repeats, word(repeatsReadout, repeatsName))],
        choices: [echoTime(e.echo.beats, times, (beats) => change('echo', { beats }))],
      };
    case 'saturation':
      return { knobs: [percent('saturation', 'amount', 'Amount', DEFAULT_EFFECTS.saturation.amount, { line: 'saturation' })], choices: [] };
    case 'distortion':
      return {
        knobs: [percent('distortion', 'amount', 'Amount', DEFAULT_EFFECTS.distortion.amount, { line: 'distortion' })],
        choices: [
          {
            id: 'kind',
            label: 'Sound',
            plain: true,
            options: DISTORTION_GROUPS.flatMap((g) => g.kinds.map((k) => ({ value: k, label: DISTORTION_LABEL[k], under: g.title }))),
            value: e.distortion.kind,
            set: (kind) => change('distortion', { kind: kind as DistortionKind }),
          },
        ],
      };
    case 'amp':
      return {
        // The tone knobs' arcs start at the middle, where they change nothing.
        knobs: AMP_KNOBS.map((k) => percent('amp', k, AMP_KNOB_LABEL[k], DEFAULT_EFFECTS.amp[k], k === 'drive' || k === 'volume' ? {} : { from: 0.5 })),
        choices: [{ id: 'kind', label: 'Sound', plain: true, about: AMP_KIND_ABOUT[e.amp.kind], options: AMP_KINDS.map((k) => ({ value: k, label: AMP_KIND_LABEL[k] })), value: e.amp.kind, set: (kind) => change('amp', { kind: kind as AmpKind }) }],
      };
    case 'bitcrusher':
      return {
        knobs: [
          percent('bitcrusher', 'crush', 'Crush', DEFAULT_EFFECTS.bitcrusher.crush, word(bitsLabel)),
          percent('bitcrusher', 'rate', 'Sample rate', DEFAULT_EFFECTS.bitcrusher.rate, word(rateLabel)),
          percent('bitcrusher', 'amount', 'Amount', DEFAULT_EFFECTS.bitcrusher.amount),
        ],
        choices: [],
      };
    case 'transientShaper':
      return {
        knobs: [
          percent('transientShaper', 'attack', 'Attack', DEFAULT_EFFECTS.transientShaper.attack, { ...word(shapeLabel), min: -1 }),
          percent('transientShaper', 'sustain', 'Sustain', DEFAULT_EFFECTS.transientShaper.sustain, { ...word(shapeLabel), min: -1 }),
        ],
        choices: [],
      };
    case 'autoWah':
      return {
        knobs: [
          percent('autoWah', 'sensitivity', 'Sensitivity', DEFAULT_EFFECTS.autoWah.sensitivity),
          percent('autoWah', 'resonance', 'Resonance', DEFAULT_EFFECTS.autoWah.resonance),
          percent('autoWah', 'amount', 'Amount', DEFAULT_EFFECTS.autoWah.amount),
        ],
        choices: [{ id: 'direction', label: 'As you play harder', options: WAH_DIRECTIONS.map((d) => ({ value: d, label: WAH_DIRECTION_LABEL[d] })), value: e.autoWah.direction, set: (d) => change('autoWah', { direction: d as TrackEffects['autoWah']['direction'] }) }],
      };
    case 'chorus':
      return {
        knobs: [percent('chorus', 'amount', 'Amount', MODULATION_START.chorus, { line: 'chorus' })],
        choices: [{ id: 'speed', label: 'Speed', options: CHORUS_SPEEDS.map((s) => ({ value: s, label: chorusSpeedLabel(s, bpm, beatsPerBar) })), value: e.chorus.speed, set: (speed) => change('chorus', { speed: speed as ChorusSpeed }) }],
      };
    case 'doubler':
      return {
        knobs: [percent('doubler', 'amount', 'Amount', MODULATION_START.doubler, { line: 'doubler' })],
        choices: [
          {
            id: 'place',
            label: 'The second take',
            options: [
              { value: 'middle', label: DOUBLER_PLACE_LABEL.middle },
              { value: 'spread', label: DOUBLER_PLACE_LABEL.spread },
            ],
            value: e.doubler.spread ? 'spread' : 'middle',
            set: (v) => change('doubler', { spread: v === 'spread' }),
          },
        ],
      };
    case 'tremolo':
      return {
        knobs: [percent('tremolo', 'amount', 'Amount', MODULATION_START.tremolo, { line: 'tremolo' })],
        choices: [
          { id: 'beats', label: 'Speed', options: TREMOLO_BEATS.map((b) => ({ value: String(b), label: tremoloSpeedLabel(b, bpm, beatUnit) })), value: String(e.tremolo.beats), set: (v) => change('tremolo', { beats: Number(v) }) },
          {
            id: 'shape',
            label: 'Shape',
            options: [
              { value: 'smooth', label: TREMOLO_SHAPE_LABEL.smooth },
              { value: 'choppy', label: TREMOLO_SHAPE_LABEL.choppy },
            ],
            value: e.tremolo.choppy ? 'choppy' : 'smooth',
            set: (v) => change('tremolo', { choppy: v === 'choppy' }),
          },
        ],
      };
    case 'phaser':
      return {
        knobs: [percent('phaser', 'amount', 'Amount', MODULATION_START.phaser, { line: 'phaser' })],
        choices: [{ id: 'bars', label: 'Speed', options: PHASER_BARS.map((b) => ({ value: String(b), label: phaserSpeedLabel(b, bpm, beatsPerBar) })), value: String(e.phaser.bars), set: (v) => change('phaser', { bars: Number(v) }) }],
      };
    case 'filter':
      return {
        knobs: [
          percent('filter', 'brightness', 'Brightness', DEFAULT_EFFECTS.filter.brightness, { ...word((v) => frequencyLabel(filterFrequency(v))), line: 'filter' }),
          percent('filter', 'resonance', 'Resonance', DEFAULT_EFFECTS.filter.resonance),
        ],
        choices: [{ id: 'sweep', label: 'Sweep', options: SWEEP_BARS.map((b) => ({ value: String(b), label: sweepLabel(b, bpm, beatsPerBar) })), value: String(e.filter.sweep), set: (v) => change('filter', { sweep: Number(v) }) }],
      };
    case 'width': {
      // Near as recorded settles on it.
      const set = (v: number) => change('width', { amount: Math.abs(v - 1) < 0.03 ? 1 : v });
      return { knobs: [{ id: 'amount', label: 'Width', value: e.width.amount, min: 0, max: WIDTH_MOST, from: 1, shown: widthName, set, reset: () => set(DEFAULT_EFFECTS.width.amount) }], choices: [] };
    }
  }
}

/** The picked band of an EQ (`index`, none when it has no bands): where it is, how far it's turned up or down and, for a bell, how wide. */
export function bandControls(eq: Eq, index: number): EffectControls<Eq> {
  const band = eq.bands[index];
  if (!band) return { knobs: [], choices: [] };
  // Where a band of its kind starts, for two quick taps to go back to.
  const start = STARTING_BANDS.find((b) => b.kind === band.kind);
  const change = (changes: Partial<EqBand>) => withBandChanged(eq, index, changes);
  const setWidth = (width: number) => change({ width: Math.round(width * 100) / 100 });
  return {
    knobs: [
      { id: 'at', label: 'Pitch', value: pitchToSlider(band.at), min: 0, max: 1, from: 0, shown: (v) => pitchLabel(sliderToPitch(v)), set: (v) => change({ at: sliderToPitch(v) }), reset: () => change({ at: start?.at ?? band.at }) },
      { id: 'db', label: 'Boost or cut', value: band.db, min: -EQ_RANGE, max: EQ_RANGE, from: 0, shown: boostLabel, typed: 'db', set: (db) => change({ db: Math.round(db) }), reset: () => change({ db: 0 }) },
      ...(band.kind === 'bell' ? [{ id: 'width', label: 'Width', value: band.width, min: EQ_NARROWEST, max: EQ_WIDEST, from: EQ_NARROWEST, shown: widthReadout, short: widthLabel, set: setWidth, reset: () => setWidth(start?.width ?? 1) }] : []),
    ],
    choices: [{ id: 'kind', label: 'Band type', about: EQ_KIND_HINT[band.kind], options: EQ_KINDS.map((k) => ({ value: k, label: EQ_KIND_LABEL[k] })), value: band.kind, set: (kind) => change({ kind: kind as EqBandKind }) }],
  };
}

/** The whole mix's saturation, glue or width: one knob each. Its EQ is `bandControls`, as a track's is. */
export function wholeMixControls(m: WholeMix, effect: 'saturation' | 'glue' | 'width'): EffectControls<WholeMix> {
  const set = (amount: number): WholeMix => ({ ...m, [effect]: { ...m[effect], amount: effect === 'width' && Math.abs(amount - 1) < 0.03 ? 1 : amount } });
  const reads: Pick<CardKnob<WholeMix>, 'label' | 'shown' | 'short' | 'typed' | 'max' | 'from'> =
    effect === 'width'
      ? { label: 'Width', shown: widthName, max: WIDTH_MOST, from: 1 }
      : effect === 'glue'
        ? { label: 'Amount', shown: strengthReadout, short: strength, max: 1, from: 0 }
        : { label: 'Amount', shown: pct, typed: 'percent', max: 1, from: 0 };
  return { knobs: [{ id: 'amount', value: m[effect].amount, min: 0, set, reset: () => set(DEFAULT_WHOLE_MIX[effect].amount), ...reads }], choices: [] };
}
