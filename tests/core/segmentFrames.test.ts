import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withFades } from '../../src/core/loop';
import { segmentFrames } from '../../src/core/segmentFrames';

const RATE = 48000;
const LONG = 10_000_000;

describe('the frames a segment plays', () => {
  it('has each piece of a clip carry on where the one before stopped, in the song and in the recording', () => {
    for (const rate of [44100, 48000]) {
      for (const startAt of [0, 0.0417, 0.5003, 1.23456]) {
        for (const size of [0.0917, 0.13891, 0.0333333, 1 / 48000 / 2 + 0.05]) {
          let last: { when: number; first: number } | null = null;
          for (let k = 0; k < 60; k++) {
            const f = segmentFrames({ at: 0.1237 + size * k, offset: 0.0711 + size * k, length: size }, startAt, rate, LONG);
            if (!f) continue;
            if (last) expect({ when: f.when, first: f.first }).toEqual(last);
            last = { when: f.when + f.count, first: f.first + f.count };
          }
          expect(last).not.toBeNull();
        }
      }
    }
  });

  it('leaves no gap in a fade as `withFades` cuts it', () => {
    const clip = { trackId: 't', file: 'a', start: 12.3456, offset: 3.21, length: 5.4321, fadeIn: 1.1113, fadeOut: 1.2007 };
    const pieces = withFades([{ clip: 0, at: clip.start, offset: clip.offset, length: clip.length }], [clip]);
    expect(pieces.length).toBeGreaterThan(10);
    let next: number | null = null;
    for (const p of pieces) {
      const f = segmentFrames(p, 0, RATE, LONG)!;
      if (next !== null) expect(f.when).toBe(next);
      next = f.when + f.count;
    }
  });

  it('skips what has gone by, and keeps count of it for the ramp', () => {
    expect(segmentFrames({ at: 1, offset: 2, length: 1 }, 1.25, RATE, LONG)).toEqual({ first: 108000, count: 36000, when: 0, skipped: 12000, whole: 48000 });
    expect(segmentFrames({ at: 1, offset: 2, length: 1 }, 2, RATE, LONG)).toBeNull();
    expect(segmentFrames({ at: 1, offset: 2, length: 0 }, 0, RATE, LONG)).toBeNull();
  });

  it('stops at the end of the recording', () => {
    expect(segmentFrames({ at: 0, offset: 2, length: 1 }, 0, RATE, 100000)).toMatchObject({ first: 96000, count: 4000 });
    expect(segmentFrames({ at: 0, offset: 3, length: 1 }, 0, RATE, 100000)).toBeNull();
  });

  it("matches the table the engine's check holds SegmentPlayer.swift to", () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/check/main.swift'), 'utf8');
    const table = /let segmentTable[^\n]*\n([\s\S]*?)\n\]/.exec(swift)![1];
    const rows = [...table.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].split(',').map((x) => Number(x.split(':').pop())));
    expect(rows.length).toBeGreaterThan(5);
    for (const [at, offset, length, startAt, rate, first, count, when, skipped, whole] of rows) {
      expect(segmentFrames({ at, offset, length }, startAt, rate, 6 * rate)).toEqual({ first, count, when, skipped, whole });
    }
  });
});
