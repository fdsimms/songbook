import { describe, expect, it } from 'vitest';
import { DEFAULT_EQ, STARTING_BANDS } from '../../src/core/eq';
import { newSong, parseSong, serializeSong } from '../../src/core/song';
import { DEFAULT_WHOLE_MIX, nativeWholeMix, NO_WHOLE_MIX, parseWholeMix, wholeMixOf, wholeMixOn, wholeMixUsed, type WholeMix } from '../../src/core/wholeMix';

const on: WholeMix = { eq: { on: true, lowCut: false, bands: [{ kind: 'bell', on: true, at: 3000, db: 4, width: 1 }] }, saturation: { on: true, amount: 0.7 }, glue: { on: true, amount: 0.25 }, width: { on: true, amount: 0.8 } };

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
    expect(parseWholeMix({ eq: { on: true, bass: 40, middleAt: 7 }, saturation: { on: true, amount: -1 }, glue: { on: 'yes', amount: 3 }, width: { on: true, amount: 7 } })).toEqual({
      // An EQ saved before bands, read as the three it had.
      eq: { ...DEFAULT_EQ, on: true, bands: [{ ...STARTING_BANDS[0], db: 12 }, STARTING_BANDS[1], STARTING_BANDS[2]] },
      saturation: { on: true, amount: 0 },
      glue: { on: false, amount: 1 },
      width: { on: true, amount: 2 },
    });
  });
});

describe('wholeMixOn', () => {
  it("names what's on in the order it plays, or nothing", () => {
    expect(wholeMixOn({})).toEqual([]);
    const off = { eq: { ...on.eq, on: false }, saturation: { ...on.saturation, on: false }, glue: { ...on.glue, on: false }, width: { ...on.width, on: false } };
    expect(wholeMixOn({ wholeMix: on })).toEqual(['EQ', 'Saturation', 'Glue', 'Stereo width']);
    expect(wholeMixOn({ wholeMix: { ...on, saturation: off.saturation, width: off.width } })).toEqual(['EQ', 'Glue']);
    expect(wholeMixOn({ wholeMix: { ...off, saturation: on.saturation } })).toEqual(['Saturation']);
    expect(wholeMixOn({ wholeMix: { ...off, eq: on.eq } })).toEqual(['EQ']);
    expect(wholeMixOn({ wholeMix: { ...off, glue: on.glue } })).toEqual(['Glue']);
    expect(wholeMixOn({ wholeMix: { ...off, width: on.width } })).toEqual(['Stereo width']);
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
      eqLowCut: false,
      eqBands: [{ kind: 'bell', frequency: 3000, gain: 4, bandwidth: 1 }],
      saturationOn: true,
      saturationDrive: 10.8,
      glueOn: true,
      glueThreshold: -10.5,
      glueHeadroom: 8.5,
      glueGain: 2.1,
      glueAttack: 0.03,
      glueRelease: 0.15,
      widthOn: true,
      widthSides: 0.8,
      plugins: [],
      beat: null,
    });
  });

  it('squeezes harder and gives more back the stronger Glue is', () => {
    const gentle = nativeWholeMix({ wholeMix: { ...on, glue: { on: true, amount: 0 } } }, 'mix');
    const strong = nativeWholeMix({ wholeMix: { ...on, glue: { on: true, amount: 1 } } }, 'mix');
    expect(strong.glueThreshold).toBeLessThan(gentle.glueThreshold);
    expect(strong.glueHeadroom).toBeLessThan(gentle.glueHeadroom);
    expect(strong.glueGain).toBeGreaterThan(gentle.glueGain);
  });

  it('leaves Saturation and Glue off stems, keeping the EQ and Width, and everything off a merge', () => {
    expect(nativeWholeMix({ wholeMix: on }, 'stems')).toMatchObject({ eqOn: true, saturationOn: false, glueOn: false, widthOn: true, widthSides: 0.8 });
    expect(nativeWholeMix({ wholeMix: on }, 'none')).toMatchObject({ eqOn: false, saturationOn: false, glueOn: false, widthOn: false });
    expect(NO_WHOLE_MIX).toMatchObject({ eqOn: false, glueOn: false, widthOn: false });
  });
});

describe('plugins on the whole mix', () => {
  const amp = { id: 'p1', type: 'aufx', subtype: 'amp1', manufacturer: 'Test', name: 'Amp', maker: 'Test Audio', on: true, state: 'plugins/p1-a.aupreset' };
  const verb = { id: 'p2', type: 'aufx', subtype: 'verb', manufacturer: 'Test', name: 'Verb', maker: 'Test Audio', on: false };

  it('are read from a song file, kept in order, and absent when there are none', () => {
    expect(parseWholeMix({ plugins: [amp, verb] })?.plugins).toEqual([amp, verb]);
    expect(parseWholeMix({ plugins: [] })?.plugins).toBeUndefined();
    expect(parseWholeMix({ plugins: [{ id: 'x' }] })?.plugins).toBeUndefined();
    const song = { ...newSong('A', new Date(2026, 11, 19, 12)), wholeMix: { ...DEFAULT_WHOLE_MIX, plugins: [amp] } };
    expect(parseSong(serializeSong(song))?.wholeMix?.plugins).toEqual([amp]);
  });

  it('count as the whole mix being used only while one is on, and are named after the effects', () => {
    expect(wholeMixUsed({ wholeMix: { ...DEFAULT_WHOLE_MIX, plugins: [verb] } })).toBe(false);
    expect(wholeMixUsed({ wholeMix: { ...DEFAULT_WHOLE_MIX, plugins: [amp] } })).toBe(true);
    expect(wholeMixOn({ wholeMix: { ...DEFAULT_WHOLE_MIX, glue: { on: true, amount: 0.5 }, plugins: [amp, verb] } })).toEqual(['Glue', 'Amp']);
  });

  it('go to the engine for the mix, and not for stems, which would run them on each stem alone', () => {
    const song = { wholeMix: { ...DEFAULT_WHOLE_MIX, plugins: [amp, verb] } };
    expect(nativeWholeMix(song, 'mix').plugins).toEqual([
      { id: 'p1', type: 'aufx', subtype: 'amp1', manufacturer: 'Test', on: true, state: 'plugins/p1-a.aupreset' },
      { id: 'p2', type: 'aufx', subtype: 'verb', manufacturer: 'Test', on: false, state: '' },
    ]);
    expect(nativeWholeMix(song, 'stems').plugins).toEqual([]);
    expect(nativeWholeMix(song, 'none').plugins).toEqual([]);
  });
});
