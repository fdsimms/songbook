import { describe, expect, it } from 'vitest';
import { cleanSample, rowsField, soundLabel, soundsIn } from '../../src/core/drumRows';
import { chokersFor, chokeTimes, panLabel, panned, shapeSample, shapedSeconds, tuneLabel, type DrumVoicing } from '../../src/core/drumSamples';
import { PLAIN_BASS, drumsKey, renderDrums, type DrumHit } from '../../src/core/drums';
import type { DrumSample, Drums, DrumSound } from '../../src/core/types';

const RATE = 8000;
const sample = (extra: Partial<DrumSample> = {}): DrumSample => ({ file: 'samples/a.wav', name: 'Toy kick', duration: 1, ...extra });
const ones = (seconds: number) => Float32Array.from({ length: Math.round(seconds * RATE) }, () => 0.5);

const render = (hits: DrumHit[], voicing: DrumVoicing, seconds = 1) => {
  const work = renderDrums(hits, [], PLAIN_BASS, seconds, RATE, voicing);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
};
const peak = (of: Float32Array) => of.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

describe('shapeSample', () => {
  it('keeps what is between Start and End', () => {
    const [out] = shapeSample([ones(1)], RATE, sample({ start: 0.25, end: 0.75 }));
    expect(out.length).toBe(RATE / 2);
  });

  it('plays an octave up in half the time and an octave down in twice it', () => {
    expect(shapeSample([ones(1)], RATE, sample({ tune: 12 }))[0].length).toBe(RATE / 2);
    expect(shapeSample([ones(1)], RATE, sample({ tune: -12 }))[0].length).toBe(RATE * 2);
    expect(shapedSeconds(sample({ tune: 12 }))).toBeCloseTo(0.5);
  });

  it('fades to nothing over Fade out, without a click at either end', () => {
    const [out] = shapeSample([ones(1)], RATE, sample({ fade: 0.5 }));
    expect(Math.abs(out[out.length - 1])).toBeLessThan(0.01);
    // An untrimmed start keeps its attack.
    expect(out[0]).toBeCloseTo(0.5);
    expect(shapeSample([ones(1)], RATE, sample({ start: 0.5 }))[0][0]).toBe(0);
    expect(out[RATE / 4]).toBeCloseTo(0.5);
    expect(out[(RATE * 3) / 4]).toBeCloseTo(0.25, 1);
  });

  it('leaves the file as it was', () => {
    const file = ones(1);
    shapeSample([file], RATE, sample({ fade: 0.5 }));
    expect(file[file.length - 1]).toBe(0.5);
  });
});

describe('pan', () => {
  it('leaves the middle alone and turns one side down', () => {
    const sound = [Float32Array.of(0.5)];
    expect(panned(sound, 0)).toBe(sound);
    expect(panned(sound, -1).map((c) => c[0])).toEqual([0.5, 0]);
    expect(panned(sound, 0.5).map((c) => c[0])).toEqual([0.25, 0.5]);
  });

  it('keeps what a stereo sound has only on the side it is panned away from', () => {
    expect(panned([Float32Array.of(0.5), Float32Array.of(0)], 1).map((c) => c[0])).toEqual([0, 0.25]);
  });

  it('reads as a side and how far', () => {
    expect([panLabel(0), panLabel(-0.3), panLabel(1)]).toEqual(['Center', '30% left', '100% right']);
    expect([tuneLabel(0), tuneLabel(-2), tuneLabel(1)]).toEqual(['As recorded', '-2 half steps', '+1 half step']);
  });
});

describe('chokeTimes', () => {
  const hit = (sound: DrumSound, at: number): DrumHit => ({ sound, at, level: 2 });

  it('cuts a sound at the next hit of what stops it, or of itself', () => {
    const rows: NonNullable<Drums['rows']> = { openHat: { sample: sample({ chokedBy: 'hat' }) } };
    const hits = [hit('openHat', 0), hit('hat', 0.2), hit('openHat', 0.5), hit('openHat', 0.7)];
    expect(chokeTimes(hits, rows).slice(0, 4)).toEqual([0.2, expect.anything(), 0.7, expect.anything()]);
  });

  it("lets an open hat of the person's own ring through a closed one when nothing stops it", () => {
    const times = chokeTimes([hit('openHat', 0), hit('hat', 0.2)], { openHat: { sample: sample() } });
    expect(times[0]).toBeGreaterThan(1);
  });

  it('offers every other row to stop a sound', () => {
    expect(chokersFor('openHat', ['kick', 'hat', 'openHat'])).toEqual(['kick', 'hat']);
  });
});

describe('rendering with your own sounds', () => {
  const own: DrumSound = 'own-x';
  const rows = (extra: Record<string, unknown> = {}) => ({ [own]: { sample: sample(), ...extra } });
  const voicing = (r: NonNullable<Drums['rows']>): DrumVoicing => ({ rows: r, samples: new Map([[own, [ones(0.25)]]]) });

  it("plays the sample where the hit falls, in one channel when nothing's to one side", () => {
    const out = render([{ sound: own, at: 0.5, level: 2 }], voicing(rows()));
    expect(out).toHaveLength(1);
    expect(peak(out[0].slice(0, RATE / 2 - 1))).toBe(0);
    expect(peak(out[0].slice(RATE / 2, RATE / 2 + 1000))).toBeGreaterThan(0.2);
  });

  it('makes two channels when a row that hits is to one side', () => {
    const out = render([{ sound: own, at: 0, level: 2 }], voicing(rows({ pan: -1 })));
    expect(out).toHaveLength(2);
    expect(peak(out[0])).toBeGreaterThan(0.2);
    expect(peak(out[1])).toBe(0);
  });

  it('keeps both sides of a stereo sound to one side, at every hit', () => {
    const voices: DrumVoicing = { rows: rows({ pan: 1 }), samples: new Map([[own, [ones(0.25), new Float32Array(ones(0.25).length)]]]) };
    const out = render([{ sound: own, at: 0, level: 2 }, { sound: own, at: 0.5, level: 2 }], voices);
    expect(peak(out[0])).toBe(0);
    const middle = render([{ sound: own, at: 0, level: 2 }], voicing(rows()));
    for (const at of [0, RATE / 2]) expect(peak(out[1].slice(at, at + 1000))).toBeCloseTo(peak(middle[0]) / 2, 2);
  });

  it('plays nothing for a row whose sample was not read', () => {
    const out = render([{ sound: own, at: 0, level: 2 }], { rows: rows(), samples: new Map() });
    expect(peak(out[0])).toBe(0);
  });

  it('changes the key when the sound or where it sits does, only for rows that hit', () => {
    const hits: DrumHit[] = [{ sound: own, at: 0, level: 2 }];
    const key = (r: NonNullable<Drums['rows']>) => drumsKey(hits, [], PLAIN_BASS, 1, 1, r);
    expect(key(rows())).not.toBe(key({ [own]: { sample: sample({ tune: 1 }) } }));
    expect(key(rows())).not.toBe(key(rows({ pan: 0.5 })));
    expect(key(rows())).toBe(key({ ...rows(), kick: { pan: 1 } }));
  });
});

describe('a row of your own', () => {
  it('is kept with its sound, and refused a file outside samples', () => {
    const rows = rowsField({ 'own-x': { sample: sample({ tune: 2 }), pan: 0.5 } }).rows;
    expect(rows?.['own-x']).toEqual({ sample: sample({ tune: 2 }), pan: 0.5 });
    expect(cleanSample(sample({ file: '../song.json' }))).toBeFalsy();
    expect(cleanSample(sample({ file: 'samples/a/b.wav' }))).toBeFalsy();
  });

  it('is named after its file', () => {
    const drums = { rows: { 'own-x': { sample: sample() } } } as unknown as Drums;
    expect(soundLabel(drums, 'own-x')).toBe('Toy kick');
    expect(soundLabel(drums, 'kick')).toBe('Kick');
    expect(soundsIn(drums)).toContain('own-x');
  });
});
