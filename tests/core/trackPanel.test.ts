import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { ADD_EFFECTS, EFFECT_NAME, ROOM_STEP, addableEffects, cleanSummary, effectSummary, effectsNote, effectsOnText, effectsSummary, fixSummary, hasSoundRow, listed, offersRoom, overTheSongSummary, routingSummary, stripSteps, tuneSummary, withStepsOn } from '../../src/core/trackPanel';
import type { Track, TrackEffects, TrackPlugin } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const on = (...keys: (keyof TrackEffects)[]): TrackEffects => {
  const e = { ...DEFAULT_EFFECTS } as TrackEffects;
  for (const k of keys) (e as unknown as Record<string, { on: boolean }>)[k] = { ...e[k], on: true };
  return e;
};
const plugin = (id: string, name: string, isOn = true): TrackPlugin => ({ id, type: 'aufx', subtype: id, manufacturer: 'Test', name, maker: 'Test', on: isOn });
const track = (more: Partial<Track> = {}): Track => ({ id: 't', name: 'Vocal', volume: 1, pan: 0, muted: false, solo: false, clips: [], ...more });

describe("a track's panel", () => {
  it('offers every effect under Add an effect, each once, with a name', () => {
    const all = ADD_EFFECTS;
    expect([...all].sort()).toEqual(Object.keys(DEFAULT_EFFECTS).sort());
    expect(new Set(all).size).toBe(all.length);
    for (const k of all) {
      expect(EFFECT_NAME[k]).toBeTruthy();
    }
  });

  it('lists names the way a sentence would', () => {
    expect(listed([])).toBe('');
    expect(listed(['Gate'])).toBe('Gate');
    expect(listed(['Gate', 'Filter'])).toBe('Gate and Filter');
    expect(listed(['Gate', 'Filter', 'Tube Amp'])).toBe('Gate, Filter and Tube Amp');
  });

  it('lists the plugins and the effects that are on, in the order they play', () => {
    const t = track({ effects: on('reverb', 'eq', 'compression'), plugins: [plugin('amp', 'Tube Amp'), plugin('off', 'Cabinet', false)] });
    expect(stripSteps(t, new Set()).map((s) => [s.name, s.on])).toEqual([
      ['Tube Amp', true],
      ['Cabinet', false],
      ['EQ', true],
      ['Compression', true],
      ['Reverb', true],
    ]);
    // A saved order is followed.
    expect(stripSteps({ ...t, effectOrder: ['reverb', 'eq'] }, new Set()).map((s) => s.name)).toEqual(['Tube Amp', 'Cabinet', 'Reverb', 'EQ', 'Compression']);
  });

  it('keeps the row of an effect switched off since the panel opened, and offers the rest to add', () => {
    const t = track({ effects: on('eq') });
    expect(stripSteps(t, new Set(['gate'])).map((s) => [s.name, s.on])).toEqual([
      ['EQ', true],
      ['Gate', false],
    ]);
    expect(addableEffects(t, new Set(['gate']))).toEqual(['compression', 'transientShaper', 'reverb', 'echo', 'deEsser', 'saturation', 'amp', 'distortion', 'bitcrusher', 'chorus', 'doubler', 'tremolo', 'phaser', 'autoWah', 'filter', 'width']);
    expect(addableEffects(track(), new Set())).toEqual(ADD_EFFECTS);
  });

  it("says what each effect is set to while its row is shut", () => {
    const times = { bpm: 120, beatsPerBar: 4, beatUnit: 4 };
    const all = track({ effects: on(...ADD_EFFECTS) });
    for (const k of ADD_EFFECTS) {
      expect(effectSummary(all, k, times)).toBeTruthy();
      expect(effectSummary(track(), k, times)).toBe('Off');
      expect(effectSummary(all, k, times)).not.toMatch(/ · |—/);
    }
    expect(effectSummary(all, 'gate', times)).toBe('Silent below −50 dB');
    const e = all.effects!;
    expect(effectSummary(track({ effects: { ...e, eq: { on: true, lowCut: true, bands: [{ kind: 'bell', on: true, at: 3000, db: 3, width: 1 }, { kind: 'low', on: true, at: 100, db: 0, width: 1 }] } } }), 'eq', times)).toBe('Low cut, 3 kHz +3 dB');
    expect(effectSummary(track({ effects: { ...e, eq: { on: true, lowCut: false, bands: [{ kind: 'bell', on: true, at: 3000, db: 3, width: 1 }, { kind: 'bell', on: false, at: 400, db: -9, width: 0.25 }] } } }), 'eq', times)).toBe('3 kHz +3 dB');
    expect(effectSummary(track({ effects: { ...e, eq: { on: true, lowCut: false, bands: [] } } }), 'eq', times)).toBe('Flat');
    expect(effectSummary(track({ effects: { ...e, reverb: { ...e.reverb, kind: 'plate', amount: 0.3 } } }), 'reverb', times)).toBe('Plate on this track only, 30%');
    expect(effectSummary(track({ effects: { ...e, echo: { on: true, beats: 0.75, repeats: 0.3, amount: 0.25 } } }), 'echo', times)).toBe('Dotted 1/8, a few repeats, 25%');
    // An amount a line sets over the song says so rather than a number that isn't heard.
    expect(effectSummary(track({ effects: e, effectLines: { reverb: { on: true, points: [{ at: 0, value: 0.2 }] } } }), 'reverb', times)).toMatch(/follows its line$/);
  });

  it('says what Clean up and Pitch correction are set to', () => {
    expect(cleanSummary({ on: false, hiss: 2, hum: 60 })).toBe('Off');
    expect(cleanSummary({ on: true, hiss: 2, hum: 60 })).toBe('Takes out hiss (Medium) and 60 Hz hum');
    expect(cleanSummary({ on: true, hiss: 0, hum: 50 })).toBe('Takes out 50 Hz hum');
    expect(cleanSummary({ on: true, hiss: 0, hum: null })).toBe('Hiss and hum are both off');
    const tune = { on: true, tonic: 7, scale: 'major', detailed: false, strength: 2, speed: 4, amount: 4 } as const;
    expect(tuneSummary({ ...tune, on: false })).toBe('Off');
    expect(tuneSummary(tune)).toBe('G major, Medium');
    expect(tuneSummary({ ...tune, detailed: true })).toBe('G major, Instant speed, 100%');
  });

  it("says once what the effects change, and doesn't call a group or a Drums track recorded", () => {
    expect(effectsNote({ name: 'Guitar' })).toBe("Effects don't change the recordings. They're heard on playback, in Share mix, and in wired headphones while you record onto this track.");
    expect(effectsNote({ name: 'Vocals', isGroup: true })).toBe("Effects here change every track in Vocals together. They're heard on playback and in Share mix.");
    expect(effectsNote({ name: 'Drums', drums: { beats: [] } as never })).not.toContain('recording');
  });

  it('says which lines change the track over the song', () => {
    expect(overTheSongSummary(track())).toBe('Volume, left and right, and sends at different points');
    expect(overTheSongSummary(track({ volumeLine: { on: true, points: [{ at: 0, db: 0 }] }, sendLine: { on: true, points: [{ at: 1, value: 0.2 }] } }))).toBe('Changing: Volume and Song reverb send');
    // A line switched on with no points yet changes nothing.
    expect(overTheSongSummary(track({ volumeLine: { on: true, points: [] } }))).toBe('Volume, left and right, and sends at different points');
  });

  it('offers starting sounds only on a track of recordings', () => {
    expect(hasSoundRow(track())).toBe(true);
    expect(hasSoundRow(track({ isGroup: true }))).toBe(false);
    expect(hasSoundRow(track({ reference: true }))).toBe(false);
    expect(hasSoundRow({ drums: {} as Track['drums'] })).toBe(false);
  });

  it('says where a track plays, one fact a line', () => {
    const group = track({ id: 'g', name: 'Drums bus', isGroup: true });
    const lead = track({ id: 'l', name: 'Lead' });
    expect(routingSummary({ tracks: [lead] }, lead)).toBe('Plays straight into the mix');
    const inGroup = track({ id: 'k', name: 'Kick', group: 'g' });
    expect(routingSummary({ tracks: [group, inGroup, lead] }, inGroup)).toBe('Plays through Drums bus');
    const ducked = track({ id: 'b', name: 'Bass', group: 'g', duck: { on: true, under: 'l', db: 6 } });
    expect(routingSummary({ tracks: [group, ducked, lead] }, ducked)).toBe('Plays through Drums bus\nTurns down under Lead');
    expect(routingSummary({ tracks: [lead, track({ id: 'p', duck: { on: true, under: 'l', db: 6, onHits: true } })] }, track({ id: 'p', duck: { on: true, under: 'l', db: 6, onHits: true } }))).toBe('Plays straight into the mix\nTurns down on each hit of Lead');
    // A duck that names a track that's gone isn't heard, so it isn't listed.
    const orphan = track({ id: 'o', name: 'Pad', duck: { on: true, under: 'gone', db: 6 } });
    expect(routingSummary({ tracks: [orphan] }, orphan)).toBe('Plays straight into the mix');
  });

  it('says what Fix the recording has switched on, and nothing when it has none', () => {
    expect(fixSummary(track(), 'C')).toBe('Nothing switched on');
    expect(fixSummary(track({ clean: { on: true, hiss: 1, hum: null } }), 'C')).toMatch(/^Clean up: Takes out hiss/);
    const both = fixSummary(track({ clean: { on: true, hiss: 1, hum: null }, tune: { on: true, tonic: 0, scale: 'major', strength: 1, detailed: false } as Track['tune'] }), 'C');
    expect(both.split('\n')).toHaveLength(2);
    expect(both).toContain('Pitch correction: ');
  });

  it('lists the effects and plugins that are on, in the order they play', () => {
    expect(effectsSummary(track())).toBe('Nothing switched on');
    expect(effectsSummary(track({ effects: on('compression', 'eq') }))).toBe('EQ and Compression');
    // An effect that's off isn't listed, and a plugin that's off isn't either.
    expect(effectsSummary(track({ effects: on('reverb'), plugins: [plugin('amp', 'Tube Amp'), plugin('off', 'Idle', false)] }))).toBe('Tube Amp and Reverb');
  });
});

describe('a whole chain at once', () => {
  it('says how many effects and plugins are on', () => {
    expect(effectsOnText(track())).toBe('No effects on');
    expect(effectsOnText(track({ effects: on('eq') }))).toBe('1 effect on');
    expect(effectsOnText(track({ effects: on('eq', 'reverb'), plugins: [plugin('p', 'Tube Amp'), plugin('q', 'Tape', false)] }))).toBe('3 effects on');
  });

  it('switches the ones named off and back on, and leaves the rest and their settings', () => {
    const t = track({ effects: on('eq', 'reverb'), plugins: [plugin('p', 'Tube Amp'), plugin('q', 'Tape', false)] });
    const steps = stripSteps(t, new Set()).filter((s) => s.on).map((s) => s.step);
    const off = withStepsOn(t, steps, false);
    expect(effectsOnText({ ...t, ...off })).toBe('No effects on');
    expect(withStepsOn({ ...t, ...off }, steps, true)).toEqual({ effects: t.effects, plugins: t.plugins });
    expect(withStepsOn(track({ effects: on('eq') }), ['reverb'], true)).toEqual({ effects: on('eq', 'reverb') });
  });
});

describe('Real room among the effects', () => {
  const t = songInARoom({ effects: on('eq') }).tracks[0];

  it('is first, on or off, for as long as a room is recorded', () => {
    expect(stripSteps(t, new Set()).map((s) => [s.name, s.on])).toEqual([['Real room', true], ['EQ', true]]);
    expect(stripSteps({ ...t, room: { ...t.room!, on: false } }, new Set())[0]).toMatchObject({ kind: 'room', on: false });
    expect(offersRoom(t, new Set())).toBe(false);
    expect(effectsOnText(t)).toBe('2 effects on');
  });

  it('is offered under Add an effect with none recorded, never on a group or a reference', () => {
    expect(stripSteps(track(), new Set())).toEqual([]);
    expect(offersRoom(track(), new Set())).toBe(true);
    expect(stripSteps(track(), new Set([ROOM_STEP])).map((s) => s.kind)).toEqual(['room']);
    expect(offersRoom(track({ isGroup: true }), new Set())).toBe(false);
    expect(offersRoom(track({ reference: true }), new Set())).toBe(false);
  });

  it('goes off and back on with the rest', () => {
    const off = withStepsOn(t, [ROOM_STEP, 'eq'], false);
    expect(off.room).toEqual({ ...t.room, on: false });
    expect(effectsOnText({ ...t, ...off })).toBe('No effects on');
    expect(withStepsOn({ ...t, ...off }, [ROOM_STEP], true).room).toEqual(t.room);
    expect(withStepsOn(t, ['eq'], false)).not.toHaveProperty('room');
  });
});
