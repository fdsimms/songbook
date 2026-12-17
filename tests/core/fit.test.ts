import { describe, expect, it } from 'vitest';
import {
  FIT_SPEED_MAX,
  FIT_SPEED_MIN,
  MAX_FIT_SECONDS,
  fitChanges,
  fitPlan,
  fitRefusal,
  fitSpeed,
  fitStart,
  fitSummary,
  fittedClip,
  fittedTakeName,
  fittedTakeNote,
  heardKeyLine,
  heardTempoLine,
  keyShift,
  nudgeFitShift,
  nudgeFromBpm,
  playFitted,
} from '../../src/core/fit';
import { NO_TEMPO } from '../../src/core/detect';
import { SHIFT_MAX } from '../../src/core/speed';
import { addClip, addTrack, newSong, newTrack } from '../../src/core/song';
import type { Clip } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const clip: Clip = { id: 'c1', takeId: 'a', start: 4, offset: 1.5, length: 8, fadeIn: 0.5, fadeOut: 2, db: 3 };
const take = { name: 'Loop' };
const at = (bpm: number | null) => ({ bpm, beatsPerBar: 4 });
// 6/8 at 46 dotted quarters a minute: 138 eighths stored.
const six = { bpm: 138, beatsPerBar: 6, beatUnit: 8 };

describe('fit', () => {
  it('starts from the tempo heard in the clip, else the song tempo, with no shift', () => {
    expect(fitStart(at(92), { bpm: 96, sure: 'sure' })).toEqual({ fromBpm: 96, shift: 0 });
    expect(fitStart(at(92), null)).toEqual({ fromBpm: 92, shift: 0 });
    expect(fitStart(at(null), { bpm: 96, sure: 'sure' })).toEqual({ fromBpm: null, shift: 0 });
    // A tempo heard as twice the song's or more is kept to the fastest it can be fitted from.
    expect(fitStart(at(60), { bpm: 180, sure: 'maybe' }).fromBpm).toBe(120);
  });

  it('fits in 6/8 by the dotted quarters heard, not as if they were eighths', () => {
    // 46 dotted quarters heard in a song at 46: no change of speed, not 300%.
    const start = fitStart(six, { bpm: 46, sure: 'sure' });
    expect(start.fromBpm).toBe(138);
    expect(fitSpeed(start, six.bpm)).toBe(1);
    expect(fitStart(six, { bpm: 48, sure: 'sure' }).fromBpm).toBe(144);
    // A nudge of 1 is a dotted quarter a minute.
    expect(nudgeFromBpm({ fromBpm: 138, shift: 0 }, 1, six).fromBpm).toBe(141);
    expect(heardTempoLine({ bpm: 48, sure: 'sure' }, six)).toBe('Heard 48 BPM (dotted quarter) in this clip.');
    expect(fitSummary(clip, { fromBpm: 144, shift: 0 }, six)).toBe("Plays at 96% speed to fit the song's 46 BPM (dotted quarter). 8.0 s becomes 8.3 s.");
    expect(fittedTakeNote(take, { fromBpm: 144, shift: 0 }, six)).toBe('Made from Loop, 48 BPM (dotted quarter) to 46 BPM (dotted quarter).');
  });

  it('plays a 96 BPM clip at 92/96 speed in a 92 BPM song, and as recorded with no tempo', () => {
    expect(fitSpeed({ fromBpm: 96 }, 92)).toBeCloseTo(92 / 96);
    expect(fitSpeed({ fromBpm: 96 }, null)).toBe(1);
    expect(fitSpeed({ fromBpm: null }, 92)).toBe(1);
  });

  it('hands the engine a rate, cents and how long the result is', () => {
    const plan = fitPlan(clip, { fromBpm: 96, shift: 2 }, 92);
    expect(plan.rate).toBeCloseTo(92 / 96);
    expect(plan.cents).toBe(200);
    expect(plan.length).toBeCloseTo((8 * 96) / 92);
    expect(fitPlan(clip, { fromBpm: null, shift: -3 }, null)).toEqual({ rate: 1, cents: -300, length: 8 });
  });

  it('nudges From tempo only as far as it can still be fitted, and Shift by as far as Speed and key goes', () => {
    expect(nudgeFromBpm({ fromBpm: 96, shift: 0 }, -5, at(92)).fromBpm).toBe(91);
    expect(nudgeFromBpm({ fromBpm: null, shift: 0 }, 1, at(92)).fromBpm).toBe(93);
    expect(nudgeFromBpm({ fromBpm: 182, shift: 0 }, 5, at(92)).fromBpm).toBe(184);
    expect(nudgeFromBpm({ fromBpm: 47, shift: 0 }, -5, at(92)).fromBpm).toBe(46);
    for (const by of [-50, 50]) {
      const speed = fitSpeed(nudgeFromBpm({ fromBpm: 92, shift: 0 }, by, at(92)), 92);
      expect(speed).toBeGreaterThanOrEqual(FIT_SPEED_MIN);
      expect(speed).toBeLessThanOrEqual(FIT_SPEED_MAX);
    }
    expect(nudgeFitShift({ fromBpm: null, shift: SHIFT_MAX }, 1).shift).toBe(SHIFT_MAX);
    expect(nudgeFitShift({ fromBpm: null, shift: -SHIFT_MAX }, -1).shift).toBe(-SHIFT_MAX);
    expect(nudgeFitShift({ fromBpm: null, shift: 0 }, -1).shift).toBe(-1);
  });

  it('refuses a version that changes nothing, a clip too long, and a speed past the limits', () => {
    expect(fitChanges({ fromBpm: 92, shift: 0 }, 92)).toBe(false);
    expect(fitRefusal(clip, take, { fromBpm: 92, shift: 0 }, 92)).toBe('Change From tempo or Shift by first.');
    expect(fitRefusal(clip, take, { fromBpm: null, shift: 0 }, null)).toBe('Choose how far to shift it first.');
    expect(fitRefusal(clip, take, { fromBpm: 96, shift: 0 }, 92)).toBeNull();
    expect(fitRefusal(clip, take, { fromBpm: null, shift: 1 }, null)).toBeNull();
    expect(fitRefusal({ length: MAX_FIT_SECONDS + 1 }, take, { fromBpm: 96, shift: 0 }, 92)).toContain('longer than 10 minutes');
    // The song's tempo changed after From tempo was set.
    expect(fitRefusal(clip, take, { fromBpm: 200, shift: 0 }, 92)).toBe("From tempo can be at most twice the song's tempo or half of it.");
  });

  it('says what the version will sound like', () => {
    expect(fitSummary(clip, { fromBpm: 96, shift: 2 }, at(92))).toBe("Plays at 96% speed to fit the song's 92 BPM, and 2 half steps higher. 8.0 s becomes 8.3 s.");
    expect(fitSummary(clip, { fromBpm: 88, shift: 0 }, at(92))).toBe("Plays at 105% speed to fit the song's 92 BPM. 8.0 s becomes 7.7 s.");
    expect(fitSummary(clip, { fromBpm: 92, shift: -1 }, at(92))).toBe('Plays 1 half step lower, at the same speed.');
    expect(fitSummary(clip, { fromBpm: 92, shift: 0 }, at(92))).toBe('');
  });

  it('says what was heard of the tempo', () => {
    expect(heardTempoLine({ bpm: 96, sure: 'sure' }, at(92))).toBe('Heard 96 BPM in this clip.');
    expect(heardTempoLine({ bpm: 96, sure: 'maybe' }, at(92))).toBe("Heard about 96 BPM in this clip. Change it if that's wrong.");
    expect(heardTempoLine({ reason: NO_TEMPO }, at(92))).toBe(NO_TEMPO);
  });

  it('works out the shift into the song key the nearer way round, a minor key by the major sharing its notes', () => {
    expect(keyShift('F', 'G')).toBe(2);
    expect(keyShift('A', 'G')).toBe(-2);
    expect(keyShift('Em', 'G')).toBe(0);
    expect(keyShift('A dorian', 'G')).toBe(0);
    expect(keyShift('D mixolydian', 'C')).toBe(5);
    expect(keyShift('Am', 'Eb')).toBe(3);
    expect(keyShift('C', 'F#')).toBe(6);
    expect(keyShift('C', 'G')).toBe(-5);
    expect(keyShift('F', '')).toBeNull();
    expect(keyShift('', 'G')).toBeNull();
  });

  it('offers the shift heard only when there is one to make', () => {
    expect(heardKeyLine({ key: 'F', sure: 'sure', alsoCouldBe: null }, 'G')).toEqual({ text: 'Heard F in this clip. The song is in G: up 2 half steps.', shift: 2 });
    expect(heardKeyLine({ key: 'Bb', sure: 'maybe', alsoCouldBe: 'Gm' }, 'A')).toEqual({ text: 'Heard about Bb in this clip. The song is in A: down 1 half step.', shift: -1 });
    expect(heardKeyLine({ key: 'Em', sure: 'sure', alsoCouldBe: null }, 'G')).toEqual({ text: "Heard Em in this clip, the song's key.", shift: null });
    expect(heardKeyLine({ key: 'F', sure: 'sure', alsoCouldBe: null }, '')).toEqual({ text: 'Heard F in this clip.', shift: null });
    expect(heardKeyLine({ reason: 'Too quiet.' }, 'G')).toEqual({ text: 'Too quiet.', shift: null });
  });

  it('names the take and says what was done to it', () => {
    expect(fittedTakeName(take)).toBe('Loop (fitted)');
    expect(fittedTakeNote(take, { fromBpm: 96, shift: 2 }, at(92))).toBe('Made from Loop, 96 BPM to 92 BPM and up 2 half steps.');
    expect(fittedTakeNote(take, { fromBpm: 96, shift: 0 }, at(92))).toBe('Made from Loop, 96 BPM to 92 BPM.');
    expect(fittedTakeNote(take, { fromBpm: null, shift: -1 }, at(null))).toBe('Made from Loop, down 1 half step.');
  });

  it('plays the fitted take from where the clip started, its fades as long as they now sound', () => {
    expect(fittedClip(clip, { id: 'b', duration: 16 }, 0.5)).toEqual({ id: 'c1', takeId: 'b', start: 4, offset: 0, length: 16, fadeIn: 1, fadeOut: 4, db: 3 });
    const plain = fittedClip({ id: 'c', takeId: 'a', start: 0, offset: 1, length: 3 }, { id: 'b', duration: 3 }, 1);
    expect(plain).toEqual({ id: 'c', takeId: 'b', start: 0, offset: 0, length: 3 });
  });

  it('puts the fitted take on the clip, only while the clip still plays what it was made from', () => {
    const track = newTrack('Loops', NOW);
    let song = addClip(addTrack(newSong('S', NOW), track, NOW), track.id, clip, NOW);
    const fitted = { id: 'b', duration: 16 };
    const placed = playFitted(song, clip, fitted, 0.5, NOW);
    expect(placed.tracks[0].clips[0]).toMatchObject({ takeId: 'b', offset: 0, length: 16 });
    song = addClip(addTrack(newSong('S', NOW), track, NOW), track.id, { ...clip, length: 7 }, NOW);
    expect(playFitted(song, clip, fitted, 0.5, NOW)).toBe(song);
    expect(playFitted(newSong('S', NOW), clip, fitted, 0.5, NOW).tracks).toEqual([]);
  });
});
