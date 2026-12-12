import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { newSong, parseSong, serializeSong } from '../../src/core/song';
import { DEFAULT_WHOLE_MIX, nativeWholeMix, NO_WHOLE_MIX, parseWholeMix, wholeMixOf, wholeMixSummary, wholeMixUsed, type WholeMix } from '../../src/core/wholeMix';

const on: WholeMix = { eq: { ...DEFAULT_EFFECTS.eq, on: true, bass: -2, middle: 4, middleAt: 3000, treble: 2, lowCut: false }, glue: { on: true, amount: 0.25 }, width: { on: true, amount: 0.8 } };

describe('parseWholeMix', () => {
  it('reads back what was written, through a song file', () => {
    const song = { ...newSong('Porch Light', new Date(2026, 11, 12, 12)), wholeMix: on };
    expect(parseSong(serializeSong(song)).wholeMix).toEqual(on);
  });

  it('leaves a song without one without one', () => {
    const song = newSong('Porch Light', new Date(2026, 11, 12, 12));
    expect(parseSong(serializeSong(song)).wholeMix).toBeUndefined();
    expect(parseWholeMix(undefined)).toBeUndefined();
    expect(parseWholeMix('loud')).toBeUndefined();
  });

  it('fills in what is missing or out of range with the defaults', () => {
    expect(parseWholeMix({})).toEqual(DEFAULT_WHOLE_MIX);
    expect(parseWholeMix({ eq: { on: true, bass: 40, middleAt: 7 }, glue: { on: 'yes', amount: 3 }, width: { on: true, amount: 7 } })).toEqual({
      eq: { ...DEFAULT_EFFECTS.eq, on: true, bass: 12 },
      glue: { on: false, amount: 1 },
      width: { on: true, amount: 2 },
    });
  });
});

describe('wholeMixSummary', () => {
  it("says what's on, or that nothing is", () => {
    expect(wholeMixSummary({})).toBe('Nothing on the whole mix');
    const off = { eq: { ...on.eq, on: false }, glue: { ...on.glue, on: false }, width: { ...on.width, on: false } };
    expect(wholeMixSummary({ wholeMix: on })).toBe('EQ, Glue and Stereo width on');
    expect(wholeMixSummary({ wholeMix: { ...on, width: off.width } })).toBe('EQ and Glue on');
    expect(wholeMixSummary({ wholeMix: { ...off, eq: on.eq } })).toBe('EQ on');
    expect(wholeMixSummary({ wholeMix: { ...off, glue: on.glue } })).toBe('Glue on');
    expect(wholeMixSummary({ wholeMix: { ...off, width: on.width } })).toBe('Stereo width on');
    expect(wholeMixUsed({ wholeMix: { ...off, width: on.width } })).toBe(true);
    expect(wholeMixUsed({})).toBe(false);
    expect(wholeMixUsed({ wholeMix: on })).toBe(true);
    expect(wholeMixOf({})).toBe(DEFAULT_WHOLE_MIX);
  });
});

describe('nativeWholeMix', () => {
  it('gives the engine the EQ as a track has it, and Glue as the dynamics processor takes it', () => {
    expect(nativeWholeMix({ wholeMix: on }, 'mix')).toEqual({
      eqOn: true,
      eqBass: -2,
      eqMiddle: 4,
      eqMiddleAt: 3000,
      eqTreble: 2,
      eqLowCut: false,
      glueOn: true,
      glueThreshold: -10.5,
      glueHeadroom: 8.5,
      glueGain: 2.1,
      glueAttack: 0.03,
      glueRelease: 0.15,
      widthOn: true,
      widthSides: 0.8,
    });
  });

  it('squeezes harder and gives more back the stronger Glue is', () => {
    const gentle = nativeWholeMix({ wholeMix: { ...on, glue: { on: true, amount: 0 } } }, 'mix');
    const strong = nativeWholeMix({ wholeMix: { ...on, glue: { on: true, amount: 1 } } }, 'mix');
    expect(strong.glueThreshold).toBeLessThan(gentle.glueThreshold);
    expect(strong.glueHeadroom).toBeLessThan(gentle.glueHeadroom);
    expect(strong.glueGain).toBeGreaterThan(gentle.glueGain);
  });

  it('leaves Glue and width off stems and everything off a merge', () => {
    expect(nativeWholeMix({ wholeMix: on }, 'stems')).toMatchObject({ eqOn: true, glueOn: false, widthOn: false });
    expect(nativeWholeMix({ wholeMix: on }, 'none')).toMatchObject({ eqOn: false, glueOn: false, widthOn: false });
    expect(NO_WHOLE_MIX).toMatchObject({ eqOn: false, glueOn: false, widthOn: false });
  });
});
