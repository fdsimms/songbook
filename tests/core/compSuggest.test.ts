import { describe, expect, it } from 'vitest';
import { lanesOf, type Lane } from '../../src/core/comp';
import { applySuggestedComp, centsOff, msOffBeat, NOTHING_TO_COMP, phrasesOf, suggestComp, suggestedLines, type LaneReading } from '../../src/core/compSuggest';
import type { Song, Take, Track } from '../../src/core/types';

const FRAME = 0.02;
const NOW = new Date(2026, 11, 15, 12);

/** A lane at `start` playing its take from the take's start. */
const lane = (key: string, start = 0, length = 4): Lane => ({ key, takeId: key, name: key, start, offset: 0, length });

/** A take's pitch: each part sung at one note from its start to its end (seconds), quiet elsewhere. */
function sung(seconds: number, parts: { from: number; to: number; midi: number }[]): Float32Array {
  const out = new Float32Array(Math.round(seconds / FRAME)).fill(NaN);
  for (const p of parts) out.fill(p.midi, Math.round(p.from / FRAME), Math.round(p.to / FRAME));
  return out;
}

const reading = (laneKey: string, pitch: Float32Array, peaks: number[] | null = null): LaneReading => ({ laneKey, pitch, peaks, peakBucket: 0.05 });
const C_MAJOR = { tonic: 0, scale: 'major' as const, bpm: null, barOne: 0 };

describe('phrases', () => {
  it('cuts in the middle of a breath most recordings take', () => {
    const a = sung(4, [{ from: 0, to: 1.5, midi: 60 }, { from: 2, to: 3.5, midi: 62 }]);
    const b = sung(4, [{ from: 0, to: 1.5, midi: 60 }, { from: 2, to: 3.5, midi: 62 }]);
    const phrases = phrasesOf([lane('a'), lane('b')], new Map([['a', a], ['b', b]]), FRAME);
    expect(phrases).toHaveLength(2);
    expect(phrases[0].start).toBe(0);
    expect(phrases[0].end).toBeCloseTo(1.75, 1);
    expect(phrases[1].start).toBeCloseTo(1.75, 1);
  });

  it("doesn't cut at a gap too short to be a breath, or one only a few recordings take", () => {
    const a = sung(4, [{ from: 0, to: 1.5, midi: 60 }, { from: 1.65, to: 3.5, midi: 62 }]);
    const b = sung(4, [{ from: 0, to: 3.5, midi: 60 }]);
    const c = sung(4, [{ from: 0, to: 3.5, midi: 60 }]);
    const short = phrasesOf([lane('a'), lane('b')], new Map([['a', a], ['b', a]]), FRAME);
    expect(short).toHaveLength(1);
    const few = phrasesOf([lane('a'), lane('b'), lane('c')], new Map([['a', sung(4, [{ from: 0, to: 1, midi: 60 }, { from: 2, to: 3.5, midi: 60 }])], ['b', b], ['c', c]]), FRAME);
    expect(few).toHaveLength(1);
  });

  it('leaves out a stretch nobody sings in', () => {
    const a = sung(6, [{ from: 2, to: 4, midi: 60 }]);
    const phrases = phrasesOf([lane('a', 0, 6), lane('b', 0, 6)], new Map([['a', a], ['b', a]]), FRAME);
    expect(phrases).toHaveLength(1);
    expect(phrases[0].start).toBeCloseTo(1, 1);
    expect(phrases[0].end).toBeCloseTo(5, 1);
  });
});

describe('scores', () => {
  it("measures how far notes are from the key's, by length", () => {
    expect(centsOff([{ length: 1, centre: 60.2 }], [0, 2, 4, 5, 7, 9, 11])).toBeCloseTo(20);
    // C# isn't in C major: a note sung there is half a step off either way.
    expect(centsOff([{ length: 1, centre: 61 }], [0, 2, 4, 5, 7, 9, 11])).toBeCloseTo(100);
    expect(centsOff([{ length: 3, centre: 60 }, { length: 1, centre: 62.4 }], [0, 2, 4, 5, 7, 9, 11])).toBeCloseTo(10);
  });

  it('measures how far notes start from the nearest eighth note', () => {
    // At 120 BPM an eighth is 250 ms.
    expect(msOffBeat([{ start: 0.5 }, { start: 0.76 }], 120, 0)).toBeCloseTo(5);
    // Counted from bar 1: with bar 1 at 0.1 s, the eighths are at 0.1, 0.35, 0.6...
    expect(msOffBeat([{ start: 0.6 }, { start: 0.86 }], 120, 0.1)).toBeCloseTo(5);
  });
});

describe('suggesting', () => {
  it('picks the recording most in tune for each phrase', () => {
    const a = sung(4, [{ from: 0, to: 1.5, midi: 60 }, { from: 2, to: 3.5, midi: 62.3 }]);
    const b = sung(4, [{ from: 0, to: 1.5, midi: 59.6 }, { from: 2, to: 3.5, midi: 62 }]);
    const picks = suggestComp([lane('a'), lane('b')], [reading('a', a), reading('b', b)], C_MAJOR, FRAME);
    expect(picks.map((p) => p.laneKey)).toEqual(['a', 'b']);
  });

  it('weighs timing with a tempo', () => {
    // Both in tune; a starts on the beat, b 100 ms late.
    const a = sung(4, [{ from: 0.5, to: 2, midi: 60 }]);
    const b = sung(4, [{ from: 0.6, to: 2, midi: 60 }]);
    expect(suggestComp([lane('a'), lane('b')], [reading('a', b), reading('b', a)], { ...C_MAJOR, bpm: 120 }, FRAME)[0].laneKey).toBe('b');
    expect(suggestComp([lane('a'), lane('b')], [reading('a', a), reading('b', b)], { ...C_MAJOR, bpm: 120 }, FRAME)[0].laneKey).toBe('a');
  });

  it('leaves out a recording too loud there, unless every one is', () => {
    const a = sung(4, [{ from: 0, to: 2, midi: 60 }]);
    const b = sung(4, [{ from: 0, to: 2, midi: 60.3 }]);
    const loud = Array.from({ length: 80 }, (_, i) => (i === 10 ? 1 : 0.5));
    expect(suggestComp([lane('a'), lane('b')], [reading('a', a, loud), reading('b', b, new Array(80).fill(0.5))], C_MAJOR, FRAME)[0].laneKey).toBe('b');
    expect(suggestComp([lane('a'), lane('b')], [reading('a', a, loud), reading('b', b, loud)], C_MAJOR, FRAME)[0].laneKey).toBe('a');
  });

  it('leaves out a recording that skipped part of the phrase', () => {
    const a = sung(4, [{ from: 0, to: 1, midi: 60 }]);
    const b = sung(4, [{ from: 0, to: 2, midi: 60.3 }]);
    expect(suggestComp([lane('a'), lane('b')], [reading('a', a), reading('b', b)], C_MAJOR, FRAME)[0].laneKey).toBe('b');
  });

  it('only picks a recording that covers the whole phrase', () => {
    const a = sung(4, [{ from: 0, to: 2, midi: 60 }]);
    const b = sung(4, [{ from: 0, to: 2, midi: 60.3 }]);
    const picks = suggestComp([lane('a', 0, 1), lane('b')], [reading('a', a), reading('b', b)], C_MAJOR, FRAME);
    expect(picks.map((p) => p.laneKey)).toEqual(['b']);
  });

  it('suggests nothing where no notes are heard', () => {
    const quiet = sung(4, []);
    expect(suggestComp([lane('a'), lane('b')], [reading('a', quiet), reading('b', quiet)], C_MAJOR, FRAME)).toEqual([]);
    expect(NOTHING_TO_COMP).toContain('Suggest a comp');
  });
});

describe('writing it', () => {
  const take = (id: string, pass: number): Take => ({ id, file: `audio/${id}.m4a`, name: `Chorus, pass ${pass}`, duration: 4, recordedAt: '2026-12-01T10:00:00', starred: false, note: '', loop: { id: 'L', pass, at: 0 } });
  const takes = [take('p1', 1), take('p2', 2), take('p3', 3)];
  const track: Track = { id: 't', name: 'Vocal', volume: 1, pan: 0, muted: false, solo: false, clips: [{ id: 'c', takeId: 'p3', start: 10, offset: 0, length: 4 }] };
  const song = { takes, tracks: [track], updatedAt: '' } as unknown as Song;
  let n = 0;
  const newId = () => `n${++n}`;

  it('plays each picked lane over its phrase, as dragging across the lanes would', () => {
    const lanes = lanesOf(song, track);
    const next = applySuggestedComp(song, 't', [{ start: 10, end: 11.75, laneKey: lanes[0].key }, { start: 11.75, end: 14, laneKey: lanes[1].key }], newId, NOW);
    const clips = next.tracks[0].clips.map((c) => [c.takeId, c.start, +(c.start + c.length).toFixed(2)]);
    // The two crossfade across 11.75, each running on into the other by half the crossfade.
    expect(clips).toEqual([
      ['p1', 10, 11.76],
      ['p2', 11.74, 14],
    ]);
    expect(next.updatedAt).toBe(NOW.toISOString());
  });

  it('skips a lane that has gone since', () => {
    expect(applySuggestedComp(song, 't', [{ start: 10, end: 12, laneKey: 'gone@0' }], newId, NOW)).toBe(song);
  });

  it('says how many phrases, and which take for how many, most first', () => {
    const lanes = lanesOf(song, track);
    const phrases = [lanes[1], lanes[0], lanes[1]].map((l, i) => ({ start: 10 + i, end: 11 + i, laneKey: l.key }));
    expect(suggestedLines(song, lanes, phrases)).toEqual(['Suggested a comp of 3 phrases:', 'Chorus, pass 2 for 2 phrases', 'Chorus, pass 1 for 1 phrase']);
    expect(suggestedLines(song, lanes, [])).toEqual([]);
  });
});
