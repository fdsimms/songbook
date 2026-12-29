import { describe, expect, it } from 'vitest';
import { barSeconds } from '../../src/core/drums';
import { CLICK, GUITAR_BEATS, beatLoop, beatName, guitarTempo, parseBeat, renderBeatLoop, sameBeat } from '../../src/core/guitarBeat';

const song = (bpm: number) => ({ bpm, beatsPerBar: 4, beatUnit: undefined, barOne: undefined });
const RATE = 8000;
const finish = (r: ReturnType<typeof renderBeatLoop>): Float32Array[] => {
  let step = r.next();
  while (!step.done) step = r.next();
  return step.value;
};
const rms = (a: Float32Array, from: number, to: number) => Math.sqrt(a.subarray(from, to).reduce((s, v) => s + v * v, 0) / (to - from));

describe('the beats offered', () => {
  it('are the click and ready-made beats, each once', () => {
    expect(GUITAR_BEATS.map((b) => b.name)).toEqual(['Click', 'Rock', 'Pop', 'Hip-hop', 'Shuffle']);
    expect(beatName('hip-hop')).toBe('Hip-hop');
  });

  it('fall back to the click for one that is not', () => {
    expect(parseBeat('polka')).toBe(CLICK);
    expect(parseBeat('rock')).toBe('rock');
    expect(beatName('polka')).toBe('Click');
  });

  it('keeps a tempo within what a song can have', () => {
    expect(guitarTempo(1000)).toBe(300);
    expect(guitarTempo(1)).toBe(20);
    expect(guitarTempo('fast')).toBe(100);
  });
});

describe('beatLoop', () => {
  it('has none for the click, which the engine plays', () => {
    expect(beatLoop(CLICK, song(100))).toBeNull();
  });

  it('is exactly two bars at the tempo, with every hit inside it', () => {
    for (const { id } of GUITAR_BEATS.slice(1)) {
      const loop = beatLoop(id, song(97), RATE)!;
      expect(loop.frames).toBe(Math.round(2 * barSeconds(song(97)) * RATE));
      expect(loop.hits.length).toBeGreaterThan(8);
      expect(Math.max(...loop.hits.map((h) => h.at)) * RATE).toBeLessThan(loop.frames);
      // The second bar is the first again.
      expect(loop.hits.filter((h) => h.at < barSeconds(song(97)) - 1e-3).length).toBe(loop.hits.length / 2);
    }
  });
});

describe('renderBeatLoop', () => {
  it('carries what rings past the end round to the start', () => {
    const loop = beatLoop('rock', song(120), RATE)!;
    // One hit just before the end: nearly all of its sound falls after it.
    const late = { hits: [{ ...loop.hits[0], at: (loop.frames - 100) / RATE }], frames: loop.frames };
    const [out] = finish(renderBeatLoop(late, RATE));
    expect(out.length).toBe(loop.frames);
    expect(rms(out, 0, 400)).toBeGreaterThan(0.02);
    expect(rms(out, loop.frames / 2, loop.frames / 2 + 400)).toBe(0);
  });
});

describe('changing the tempo while it plays', () => {
  it('goes on from the same beat', () => {
    // Beat 8 at 120 is 4 seconds in, and 8 seconds in at 60.
    expect(sameBeat(4, 120, 60)).toBe(8);
    expect(sameBeat(8, 60, 120)).toBe(4);
    expect(sameBeat(3, 92, 92)).toBe(3);
  });

  it('starts at the beginning when it had not begun, or with no tempo to go to', () => {
    expect(sameBeat(-0.5, 120, 60)).toBe(0);
    expect(sameBeat(4, 120, 0)).toBe(0);
  });
});
