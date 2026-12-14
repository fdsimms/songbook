import { describe, expect, it } from 'vitest';
import {
  addLinePoint,
  lineHeight,
  lineIsOn,
  lineKindsOf,
  lineOf,
  lineValueAt,
  lineValueLabel,
  nudgeLinePoint,
  panLabel,
  snapPan,
  panLineOf,
  parseLines,
  removeLinePoint,
  sendHeard,
  sendLineOf,
  shownLineKind,
  switchValueLine,
  valueAtHeight,
  withLine,
} from '../../src/core/lines';
import { DEFAULT_EFFECTS, effectsTail, nativeEffectLines } from '../../src/core/effects';
import { DEFAULT_SONG_ECHO, songEchoUsed } from '../../src/core/songEcho';
import { mixOf } from '../../src/core/timeline';
import { comparedSound } from '../../src/core/reference';
import { DEFAULT_SONG_REVERB, songReverbUsed } from '../../src/core/songReverb';
import { mixChanged, saveMixVersion, switchMixVersion } from '../../src/core/mixVersions';
import { parseSong } from '../../src/core/song';
import type { Song, Track } from '../../src/core/types';

const now = new Date(2026, 11, 13, 12);

const track = (over: Partial<Track> = {}): Track => ({ id: 'g', name: 'Guitar', volume: 1, pan: 0, muted: false, solo: false, clips: [], ...over });

const song = (tracks: Track[]): Song =>
  ({
    id: 's',
    title: 'Porch Light',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    bpm: 100,
    beatsPerBar: 4,
    takes: [],
    tracks,
    sections: [],
    lyrics: [],
  }) as unknown as Song;

describe('lineValueAt', () => {
  const pts = [
    { at: 10, value: 0 },
    { at: 20, value: -0.6 },
  ];
  it('is flat before the first point and after the last', () => {
    expect(lineValueAt(pts, 0)).toBe(0);
    expect(lineValueAt(pts, 30)).toBe(-0.6);
  });
  it('is straight between points', () => {
    expect(lineValueAt(pts, 15)).toBeCloseTo(-0.3);
  });
  it('is 0 with no points', () => {
    expect(lineValueAt([], 5)).toBe(0);
  });
});

describe('lineOf and withLine', () => {
  it('read a volume line as values in dB and write it back', () => {
    const t = track({ volumeLine: { on: true, points: [{ at: 1, db: -3 }] } });
    const line = lineOf(t, 'volume')!;
    expect(line.points).toEqual([{ at: 1, value: -3 }]);
    expect(withLine({}, 'volume', line)).toEqual({ volumeLine: { on: true, points: [{ at: 1, db: -3 }] } });
  });
  it('put a pan or send line in its own field', () => {
    const line = { on: true, points: [{ at: 1, value: 0.5 }] };
    expect(withLine({}, 'pan', line)).toEqual({ panLine: line });
    expect(withLine({}, 'send', line)).toEqual({ sendLine: line });
  });
  it('count a line as on only with a point', () => {
    expect(lineIsOn(track({ panLine: { on: true, points: [] } }), 'pan')).toBe(false);
    expect(lineIsOn(track({ panLine: { on: false, points: [{ at: 0, value: 1 }] } }), 'pan')).toBe(false);
    expect(lineIsOn(track({ panLine: { on: true, points: [{ at: 0, value: 1 }] } }), 'pan')).toBe(true);
  });
});

describe('lineKindsOf', () => {
  it('leaves the sends out for a reference track', () => {
    expect(lineKindsOf(track())).toEqual(['volume', 'pan', 'send', 'echoSend']);
    expect(lineKindsOf(track({ reference: true }))).toEqual(['volume', 'pan']);
  });
  it("offers a line for each effect that's on, in the order their panels come", () => {
    const effects = { ...DEFAULT_EFFECTS, filter: { ...DEFAULT_EFFECTS.filter, on: true }, reverb: { ...DEFAULT_EFFECTS.reverb, on: true }, eq: { ...DEFAULT_EFFECTS.eq, on: true } };
    expect(lineKindsOf(track({ effects }))).toEqual(['volume', 'pan', 'send', 'echoSend', 'reverb', 'filter']);
  });
});

describe('shownLineKind', () => {
  it('keeps the picked kind where the track has it', () => {
    expect(shownLineKind(track(), 'send')).toBe('send');
  });
  it("falls back to volume on a track that hasn't that line", () => {
    // The pick is kept when another track is opened: a reference has no send, and reverb is off here.
    expect(shownLineKind(track({ reference: true }), 'send')).toBe('volume');
    expect(shownLineKind(track(), 'reverb')).toBe('volume');
  });
});

describe('points', () => {
  it('are added in time order and kept in range', () => {
    const r = addLinePoint('pan', [{ at: 10, value: 0 }], { at: 5, value: -3 });
    expect(r).toEqual({ points: [{ at: 5, value: -1 }, { at: 10, value: 0 }], index: 0 });
    expect(addLinePoint('send', [], { at: 1, value: 2 }).points).toEqual([{ at: 1, value: 1 }]);
  });
  it('are not added when not a number', () => {
    expect(addLinePoint('send', [], { at: NaN, value: 0.5 })).toEqual({ points: [], index: -1 });
  });
  it('move past each other and say where the moved one went', () => {
    const r = nudgeLinePoint('pan', [{ at: 1, value: 0 }, { at: 2, value: 0 }], 0, { at: 1.5, value: -0.05 });
    expect(r).toEqual({ points: [{ at: 2, value: 0 }, { at: 2.5, value: -0.05 }], index: 1 });
  });
  it('on a volume line are in dB, as volume.ts keeps them', () => {
    const r = addLinePoint('volume', [], { at: 1, value: 40 });
    expect(r.points).toEqual([{ at: 1, value: 12 }]);
    expect(nudgeLinePoint('volume', r.points, 0, { value: -3 }).points).toEqual([{ at: 1, value: 9 }]);
  });
  it('are removed', () => {
    expect(removeLinePoint([{ at: 1, value: 0.2 }, { at: 2, value: 0.4 }], 0)).toEqual([{ at: 2, value: 0.4 }]);
  });
});

describe('switchValueLine', () => {
  it('starts a pan line where the track sits now, at the playhead', () => {
    expect(switchValueLine(track({ pan: -0.4 }), 'pan', true, 12.345)).toEqual({ on: true, points: [{ at: 12.35, value: -0.4 }] });
  });
  it('starts a send line at the send', () => {
    expect(switchValueLine(track({ songReverbSend: 0.2 }), 'send', true, 3)).toEqual({ on: true, points: [{ at: 3, value: 0.2 }] });
    expect(switchValueLine(track(), 'send', true, 3)).toEqual({ on: true, points: [{ at: 3, value: 0 }] });
  });
  it('keeps the points when turned off and back on', () => {
    const t = track({ panLine: { on: true, points: [{ at: 1, value: 0.5 }] } });
    const off = switchValueLine(t, 'pan', false, 9);
    expect(off).toEqual({ on: false, points: [{ at: 1, value: 0.5 }] });
    expect(switchValueLine({ ...t, panLine: off }, 'pan', true, 9)).toEqual({ on: true, points: [{ at: 1, value: 0.5 }] });
  });
  it('starts a volume line at 0 dB', () => {
    expect(switchValueLine(track({ volume: 2 }), 'volume', true, 4)).toEqual({ on: true, points: [{ at: 4, value: 0 }] });
  });
});

describe('lane heights', () => {
  it('put left at the top for pan', () => {
    expect(lineHeight('pan', -1)).toBe(1);
    expect(lineHeight('pan', 0)).toBe(0.5);
    expect(lineHeight('pan', 1)).toBe(0);
  });
  it('read a tap back to 5%, landing on center near it', () => {
    expect(valueAtHeight('pan', 0.8)).toBeCloseTo(-0.6);
    expect(valueAtHeight('pan', 0.54)).toBe(0);
    expect(valueAtHeight('send', 0.33)).toBeCloseTo(0.35);
    for (const v of [-1, -0.5, 0, 0.25, 1]) expect(valueAtHeight('pan', lineHeight('pan', v))).toBeCloseTo(v);
  });
});

describe('labels', () => {
  it('say where a track sits and how much it sends', () => {
    expect(panLabel(0.02)).toBe('Center');
    expect(panLabel(-0.6)).toBe('60% left');
    expect(panLabel(0.2)).toBe('20% right');
    expect(lineValueLabel('send', 0)).toBe('Off');
    expect(lineValueLabel('send', 0.35)).toBe('35%');
    expect(lineValueLabel('volume', 3)).toBe('+3.0 dB');
  });
});

describe('the mix', () => {
  const panned = track({
    pan: 0.3,
    songReverbSend: 0.2,
    panLine: { on: true, points: [{ at: 10, value: 0 }, { at: 12, value: -0.6 }] },
    sendLine: { on: true, points: [{ at: 0, value: 0.1 }] },
  });
  it('hands the engine each line that is on, time and value in turn', () => {
    expect(panLineOf(panned)).toEqual([10, 0, 12, -0.6]);
    expect(sendLineOf(panned)).toEqual([0, 0.1]);
    expect(panLineOf({ panLine: { ...panned.panLine!, on: false } })).toEqual([]);
    const [entry] = mixOf(song([panned]), {});
    expect(entry.panLine).toEqual([10, 0, 12, -0.6]);
    expect(entry.sendLine).toEqual([0, 0.1]);
    expect(entry.pan).toBe(0.3);
  });
  it('hears the song reverb from a send line even with the send at 0', () => {
    const t = track({ sendLine: { on: true, points: [{ at: 0, value: 0 }, { at: 30, value: 0.4 }] } });
    expect(sendHeard(t)).toBe(true);
    expect(songReverbUsed(song([t]))).toBe(true);
    expect(effectsTail(t, 1, 100, DEFAULT_SONG_REVERB, DEFAULT_SONG_ECHO)).toBeGreaterThan(0);
  });
  it('does not hear it from a send line that stays at 0, whatever the send says', () => {
    const t = track({ songReverbSend: 0.5, sendLine: { on: true, points: [{ at: 0, value: 0 }] } });
    expect(sendHeard(t)).toBe(false);
    expect(songReverbUsed(song([t]))).toBe(false);
  });
  it('clears the send line of a track silenced while comparing with a reference', () => {
    const ref = track({ id: 'r', name: 'Original', reference: true, clips: [{ id: 'c', takeId: 'k', start: 0, offset: 0, length: 5 }] });
    const s = song([panned, ref]);
    const sound = { mix: mixOf(s, {}), songReverb: { on: true } as never, wholeMix: {} as never };
    const compared = comparedSound(s, sound, { trackId: 'r', hearing: 'reference', level: 1 } as never);
    const g = compared.mix.find((m) => m.trackId === 'g')!;
    expect(g.send).toBe(0);
    expect(g.sendLine).toEqual([]);
    const r = compared.mix.find((m) => m.trackId === 'r')!;
    expect(r.panLine).toEqual([]);
    expect(r.sendLine).toEqual([]);
  });
});

describe('saving', () => {
  it('reads both lines from a song file, dropping points that are not numbers', () => {
    expect(parseLines({ panLine: { on: true, points: [{ at: 1, value: -2 }, { at: 'x', value: 0 }] }, sendLine: 'no' })).toEqual({
      panLine: { on: true, points: [{ at: 1, value: -1 }] },
    });
    expect(parseLines({})).toEqual({});
  });
  it('keeps the lines through a song file', () => {
    const s = song([track({ panLine: { on: true, points: [{ at: 2, value: 0.5 }] }, sendLine: { on: false, points: [{ at: 1, value: 0.3 }] } })]);
    const read = parseSong(JSON.stringify(s));
    expect(read.tracks[0].panLine).toEqual({ on: true, points: [{ at: 2, value: 0.5 }] });
    expect(read.tracks[0].sendLine).toEqual({ on: false, points: [{ at: 1, value: 0.3 }] });
  });
  it('keeps them in a mix version, and switching to one without them takes them off', () => {
    const plain = song([track()]);
    const saved = saveMixVersion(plain, 'Dry', now);
    const drawn: Song = { ...saved, tracks: [track({ panLine: { on: true, points: [{ at: 2, value: 0.5 }] } })] };
    expect(mixChanged(drawn, saved.mixVersions![0])).toBe(true);
    const back = switchMixVersion(drawn, saved.mixVersions![0].id, now);
    expect(back.tracks[0].panLine).toBeUndefined();
  });
});

describe('effect lines', () => {
  const effects = {
    ...DEFAULT_EFFECTS,
    filter: { ...DEFAULT_EFFECTS.filter, on: true, brightness: 0.4 },
    reverb: { ...DEFAULT_EFFECTS.reverb, on: true, amount: 0.3 },
  };
  const opening = { on: true, points: [{ at: 20, value: 0.2 }, { at: 30, value: 1 }] };

  it('keeps each effect line beside the others', () => {
    const first = withLine({}, 'filter', opening);
    const both = withLine(first, 'reverb', { on: true, points: [{ at: 0, value: 0.5 }] });
    expect(both.effectLines).toEqual({ filter: opening, reverb: { on: true, points: [{ at: 0, value: 0.5 }] } });
    expect(lineOf(both, 'filter')).toEqual(opening);
  });
  it("starts a line where the effect's setting is now", () => {
    expect(switchValueLine(track({ effects }), 'filter', true, 12)).toEqual({ on: true, points: [{ at: 12, value: 0.4 }] });
    expect(switchValueLine(track({ effects }), 'reverb', true, 3)).toEqual({ on: true, points: [{ at: 3, value: 0.3 }] });
  });
  it('shows the filter as a frequency and the amounts as a percent', () => {
    expect(lineValueLabel('filter', 1)).toMatch(/kHz|Hz/);
    expect(lineValueLabel('saturation', 0.25)).toBe('25%');
    expect(lineValueLabel('echoSend', 0)).toBe('Off');
  });
  it('hands the engine a line only while both it and its effect are on, in the units the effect takes', () => {
    const t = track({ effects, effectLines: { filter: opening, echo: { on: true, points: [{ at: 0, value: 1 }] } } });
    const lines = nativeEffectLines(t);
    expect(lines.filterLine).toHaveLength(4);
    expect(lines.filterLine[0]).toBe(20);
    expect(lines.filterLine[3]).toBeGreaterThan(lines.filterLine[1]);
    expect(lines.echoLine).toEqual([]);
    expect(nativeEffectLines({ ...t, effectLines: { reverb: { on: true, points: [{ at: 0, value: 1 }] } } }).reverbLine).toEqual([0, 60]);
    const [entry] = mixOf(song([t]), {});
    expect(entry.filterLine).toEqual(lines.filterLine);
    expect(entry.echoLine).toEqual([]);
  });
  it('reads effect lines from a song file, keeping only the kinds it knows', () => {
    expect(parseLines({ effectLines: { filter: opening, wobble: opening, echo: 'no' } })).toEqual({ effectLines: { filter: opening } });
    const read = parseSong(JSON.stringify(song([track({ effects, effectLines: { filter: opening }, echoSendLine: { on: true, points: [{ at: 1, value: 0.4 }] } })])));
    expect(read.tracks[0].effectLines).toEqual({ filter: opening });
    expect(read.tracks[0].echoSendLine).toEqual({ on: true, points: [{ at: 1, value: 0.4 }] });
  });
  it('hears the song echo from an echo send line', () => {
    const t = track({ echoSendLine: { on: true, points: [{ at: 0, value: 0 }, { at: 10, value: 0.5 }] } });
    expect(songEchoUsed(song([t]))).toBe(true);
    expect(effectsTail(t, 1, 100, DEFAULT_SONG_REVERB, DEFAULT_SONG_ECHO)).toBeGreaterThan(0);
    expect(songEchoUsed(song([track({ songEchoSend: 0.5, echoSendLine: { on: true, points: [{ at: 0, value: 0 }] } })]))).toBe(false);
  });
  it('keeps effect lines and echo sends in a mix version', () => {
    const plain = song([track({ effects })]);
    const saved = saveMixVersion(plain, 'Dry', now);
    const drawn: Song = { ...saved, tracks: [track({ effects, effectLines: { filter: opening }, songEchoSend: 0.3 })] };
    expect(mixChanged(drawn, saved.mixVersions![0])).toBe(true);
    const back = switchMixVersion(drawn, saved.mixVersions![0].id, now);
    expect(back.tracks[0].effectLines).toBeUndefined();
    expect(back.tracks[0].songEchoSend).toBeUndefined();
  });
});

describe('snapPan', () => {
  it('puts a pan close to the middle in the middle and leaves the rest', () => {
    expect(snapPan(0.04)).toBe(0);
    expect(snapPan(-0.049)).toBe(0);
    expect(snapPan(0.3)).toBe(0.3);
    expect(snapPan(-1)).toBe(-1);
  });
});
