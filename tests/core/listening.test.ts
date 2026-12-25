import { describe, expect, it } from 'vitest';
import { CHECK_SECONDS, growingClip, keptText, LISTEN_LONGEST, LISTEN_STEP, listensOver, listensTo, listensUnder, partOf, partToKeep, playedAlong, playedAlongText, stretchToCheck, whereItLands } from '../../src/core/listening';

/** Levels a step at a time: `seconds` of each level in turn, never quite the same twice. */
const levels = (...parts: [level: number, seconds: number][]): number[] =>
  parts.flatMap(([level, seconds]) => Array.from({ length: Math.round(seconds / LISTEN_STEP) }, (_, i) => level * (0.8 + 0.2 * Math.sin(i * 1.7))));

describe('listensTo', () => {
  const playing = { on: true, asItIs: true, speed: { rate: 1, cents: 0 } };
  it('listens while the song plays as it is, and only with the setting on', () => {
    expect(listensTo(playing)).toBe(true);
    expect(listensTo({ ...playing, on: false })).toBe(false);
    expect(listensTo({ ...playing, asItIs: false })).toBe(false);
  });
  it("doesn't listen at another speed or key, where a recording wouldn't fit the song", () => {
    expect(listensTo({ ...playing, speed: { rate: 0.8, cents: 0 } })).toBe(false);
    expect(listensTo({ ...playing, speed: { rate: 1, cents: 100 } })).toBe(false);
  });
});

describe('what it hears over each output', () => {
  it("keeps what's played on the speaker, for the song to be told from what was played", () => {
    expect(listensUnder('speaker', 0)).toBe(true);
    expect(listensUnder('wired', 0)).toBe(false);
    // An interface's inputs hear instruments, not the room.
    expect(listensUnder('speaker', 2)).toBe(false);
  });
  it("doesn't listen over AirPlay", () => {
    expect(listensOver('airplay')).toBe(false);
    expect(listensOver('bluetooth')).toBe(true);
  });
});

describe('playedAlong', () => {
  it('hears playing over a quiet room', () => {
    expect(playedAlong(levels([0.001, 5], [0.08, 4], [0.001, 5]))).toBe(true);
  });
  it('hears quiet playing', () => {
    expect(playedAlong(levels([0.001, 5], [0.008, 4], [0.001, 5]))).toBe(true);
  });
  it('hears someone who never stopped, so there was no room to hear', () => {
    expect(playedAlong(levels([0.1, 20]))).toBe(true);
  });
  it('hears nothing in a room, quiet or humming', () => {
    expect(playedAlong(levels([0.0005, 30]))).toBe(false);
    expect(playedAlong(levels([0.003, 30]))).toBe(false);
  });
  it('takes a cough or a chair for what it is', () => {
    expect(playedAlong(levels([0.001, 10], [0.2, 0.4], [0.001, 10]))).toBe(false);
  });
  it('has nothing to say about nothing', () => {
    expect(playedAlong([])).toBe(false);
  });
  it("doesn't take what's left of the song for playing", () => {
    const heard = levels([0.2, 20]);
    expect(playedAlong(heard.map((v) => v * 0.1), heard)).toBe(false);
    expect(playedAlong(heard.map((v, i) => (i > 100 && i < 180 ? v * 0.6 : v * 0.1)), heard)).toBe(true);
  });
});

describe('stretchToCheck', () => {
  it('is all of a short recording', () => {
    const { from, length } = stretchToCheck(levels([0.1, 12]), [], 0);
    expect(from).toBe(0);
    expect(length).toBeCloseTo(12);
  });
  it('is where the microphone heard what was playing least explains', () => {
    // The song at an even level, heard at a third of it, and a singer from 70 to 80 seconds.
    const song = levels([0.3, 120]);
    const heard = song.map((v, i) => v / 3 + (i >= 1400 && i < 1600 ? 0.2 : 0));
    const { from, length } = stretchToCheck(heard, song, 0);
    expect(length).toBe(CHECK_SECONDS);
    expect(from).toBeLessThanOrEqual(70);
    expect(from + length).toBeGreaterThanOrEqual(80);
  });
  it('lines the two up by how far into the one the other starts', () => {
    // The song gets louder at 60 seconds, which isn't someone singing.
    const song = levels([0.05, 60], [0.5, 60]);
    const heard = song.slice(200).map((v, i) => v / 3 + (i >= 100 && i < 300 ? 0.1 : 0));
    const { from } = stretchToCheck(heard, song, 200 * LISTEN_STEP);
    expect(from).toBeLessThanOrEqual(5);
  });
});

describe('partToKeep', () => {
  const run = (duration: number, firstSampleAt = 0.2) => ({ duration, firstSampleAt });
  it('is the whole of it', () => {
    expect(partToKeep(run(42), 0.1, null, null)).toEqual({ from: 0, length: 42 });
  });
  it('is the last ten minutes of a long one', () => {
    expect(partToKeep(run(LISTEN_LONGEST + 90), 0.1, null, null)).toEqual({ from: 90, length: LISTEN_LONGEST });
  });
  it('leaves out the times round a loop before anyone played, and after', () => {
    // Four times round 4 seconds, played along with the second and third.
    const kept = partToKeep(run(16, 0), 0, { start: 0, end: 4 }, levels([0.001, 4], [0.1, 8], [0.001, 4]));
    expect(kept.from).toBeCloseTo(4);
    expect(kept.length).toBeCloseTo(8);
  });
  it('keeps a quiet time round between two played', () => {
    const kept = partToKeep(run(12, 0), 0, { start: 0, end: 4 }, levels([0.1, 4], [0.001, 4], [0.1, 4]));
    expect(kept).toEqual({ from: 0, length: 12 });
  });
  it("keeps every time round when it can't be told which were played", () => {
    expect(partToKeep(run(12, 0), 0, { start: 0, end: 4 }, null)).toEqual({ from: 0, length: 12 });
  });
  it('starts a long loop at the start of a time round', () => {
    const { from, length } = partToKeep(run(LISTEN_LONGEST + 10, 0), 0, { start: 0, end: 8 }, null);
    expect(from).toBeCloseTo(16);
    expect(from + length).toBeCloseTo(LISTEN_LONGEST + 10);
  });
});

describe('whereItLands', () => {
  it('is where a recording of the same would be, moved back by the delay', () => {
    const clip = whereItLands({ duration: 10, firstSampleAt: 8.3 }, 0.1, 8, null);
    expect(clip?.start).toBeCloseTo(8.2);
    expect(clip?.length).toBeCloseTo(10);
  });
  it('leaves out what came before the song played from there', () => {
    const clip = whereItLands({ duration: 10, firstSampleAt: 8.05 }, 0.25, 8, null);
    expect(clip?.start).toBeCloseTo(8);
    expect(clip?.offset).toBeCloseTo(0.2);
  });
  it('is the time round that would play, its offset into the whole', () => {
    const clip = whereItLands({ duration: 12, firstSampleAt: 4 }, 0, 4, { start: 4, end: 8 });
    expect(clip?.start).toBeCloseTo(4);
    expect(clip?.length).toBeCloseTo(4);
    expect(clip!.offset % 4).toBeCloseTo(0);
  });
  it('holds for a part of it as a recording of its own', () => {
    const clip = whereItLands(partOf({ duration: 700, firstSampleAt: 0.5 }, { from: 100, length: 600 }), 0, 0, null);
    expect(clip?.start).toBeCloseTo(100.5);
  });
});

describe('growingClip', () => {
  const heard = { from: 10, pass: 0, seconds: 6 };
  it('grows to the playhead', () => {
    expect(growingClip(heard, { position: 14, playing: true, loop: null, pass: 0 })).toEqual({ start: 10, length: 4 });
  });
  it('stays as it was once the song stops, wherever the playhead goes', () => {
    expect(growingClip(heard, { position: 0, playing: false, loop: null, pass: 0 })).toEqual({ start: 10, length: 6 });
  });
  it("starts again at the loop's start each time round", () => {
    const loop = { start: 8, end: 12 };
    const round = { from: 9, pass: 1, seconds: 20 };
    expect(growingClip(round, { position: 11, playing: true, loop, pass: 1 })).toEqual({ start: 9, length: 2 });
    expect(growingClip(round, { position: 10, playing: true, loop, pass: 3 })).toEqual({ start: 8, length: 2 });
  });
  it('is never less than nothing', () => {
    expect(growingClip(heard, { position: 9.9, playing: true, loop: null, pass: 0 }).length).toBe(0);
  });
});

describe('what it says', () => {
  it('says how long you played for', () => {
    expect(playedAlongText(12.4)).toBe('You played along for 0:12.');
    expect(playedAlongText(0.4)).toBe('You played along for 0:01.');
  });
  it('says what it was kept as, and where', () => {
    expect(keptText(['Take 7'], null)).toBe('Kept as Take 7 on a new track.');
    expect(keptText(['Take 7'], 'Vocals')).toBe('Kept as Take 7 on Vocals.');
    expect(keptText(['Chorus 1', 'Chorus 2', 'Chorus 3'], 'Vocals')).toBe('Kept as 3 takes on Vocals.');
    expect(keptText(['Take 7'], undefined)).toBe('Kept as Take 7.');
  });
});
