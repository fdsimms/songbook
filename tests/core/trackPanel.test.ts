import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { EFFECT_ABOUT, EFFECT_NAME, MAIN_EFFECTS, MORE_EFFECTS, hasSoundRow, listed, moreEffectsSummary, onOutsideSimple, orderSummary, overTheSongSummary } from '../../src/core/trackPanel';
import type { Track, TrackEffects, TrackPlugin } from '../../src/core/types';

const on = (...keys: (keyof TrackEffects)[]): TrackEffects => {
  const e = { ...DEFAULT_EFFECTS } as TrackEffects;
  for (const k of keys) (e as unknown as Record<string, { on: boolean }>)[k] = { ...e[k], on: true };
  return e;
};
const plugin = (id: string, name: string, isOn = true): TrackPlugin => ({ id, type: 'aufx', subtype: id, manufacturer: 'Test', name, maker: 'Test', on: isOn });
const track = (more: Partial<Track> = {}): Track => ({ id: 't', name: 'Vocal', volume: 1, pan: 0, muted: false, solo: false, clips: [], ...more });

describe("a track's panel", () => {
  it('has every effect in one of its two lists, each with a name and a line on what it does', () => {
    const all = [...MAIN_EFFECTS, ...MORE_EFFECTS];
    expect([...all].sort()).toEqual(Object.keys(DEFAULT_EFFECTS).sort());
    expect(new Set(all).size).toBe(all.length);
    for (const k of all) {
      expect(EFFECT_NAME[k]).toBeTruthy();
      expect(EFFECT_ABOUT[k]).toMatch(/\.$/);
      expect(EFFECT_ABOUT[k]).not.toContain('—');
    }
  });

  it('lists names the way a sentence would', () => {
    expect(listed([])).toBe('');
    expect(listed(['Gate'])).toBe('Gate');
    expect(listed(['Gate', 'Filter'])).toBe('Gate and Filter');
    expect(listed(['Gate', 'Filter', 'Tube Amp'])).toBe('Gate, Filter and Tube Amp');
  });

  it('says what is on inside More effects while it is shut, plugins included', () => {
    expect(moreEffectsSummary(track())).toBe('De-esser, Gate, Saturation, Distortion, Chorus, Doubler, Tremolo, Phaser, Filter and Stereo width, and plugins');
    expect(moreEffectsSummary(track({ effects: on('gate', 'reverb') }))).toBe('On: Gate');
    expect(moreEffectsSummary(track({ effects: on('gate', 'width'), plugins: [plugin('amp', 'Tube Amp'), plugin('off', 'Chorus', false)] }))).toBe('On: Gate, Stereo width and Tube Amp');
  });

  it('says which lines change the track over the song', () => {
    expect(overTheSongSummary(track())).toBe('Volume, left and right, and sends at different points');
    expect(overTheSongSummary(track({ volumeLine: { on: true, points: [{ at: 0, db: 0 }] }, sendLine: { on: true, points: [{ at: 1, value: 0.2 }] } }))).toBe('Changing: Volume and Reverb send');
    // A line switched on with no points yet changes nothing.
    expect(overTheSongSummary(track({ volumeLine: { on: true, points: [] } }))).toBe('Volume, left and right, and sends at different points');
  });

  it('says whether the effects play in the usual order', () => {
    expect(orderSummary(track({ effects: on('eq', 'reverb') }))).toBe('The usual order');
    expect(orderSummary(track({ effects: on('eq', 'reverb'), effectOrder: ['reverb', 'eq'] }))).toBe('Your own order');
  });

  it('offers starting sounds only on a track of recordings', () => {
    expect(hasSoundRow(track())).toBe(true);
    expect(hasSoundRow(track({ isGroup: true }))).toBe(false);
    expect(hasSoundRow(track({ reference: true }))).toBe(false);
    expect(hasSoundRow({ drums: {} as Track['drums'] })).toBe(false);
  });

  it('tells Simple what else is switched on, and nothing when it shows it all', () => {
    expect(onOutsideSimple(track())).toEqual([]);
    // EQ, compression, saturation, distortion and reverb are the Sound row's; Clean up and the reverb send have rows of their own.
    expect(onOutsideSimple(track({ effects: on('eq', 'compression'), clean: { on: true, hiss: 1, hum: null }, songReverbSend: 0.3 }))).toEqual([]);
    expect(
      onOutsideSimple(
        track({
          effects: on('eq', 'reverb', 'gate'),
          tune: { on: true } as Track['tune'],
          plugins: [plugin('amp', 'Tube Amp')],
          songEchoSend: 0.2,
          duck: { on: true, under: 'x', db: 6 },
          volumeLine: { on: true, points: [{ at: 0, db: 0 }] },
        }),
      ),
    ).toEqual(['Pitch correction', 'Gate', 'Tube Amp', 'Echo send', 'Turn down under another track', 'Changes over the song']);
    // A group has no Sound row, so its EQ and compression are named too.
    expect(onOutsideSimple(track({ isGroup: true, effects: on('eq', 'compression') }))).toEqual(['EQ', 'Compression']);
  });
});
