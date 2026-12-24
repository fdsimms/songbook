import { describe, expect, it } from 'vitest';
import { beatParts, playingLine, swingControls } from '../../src/core/beatParts';
import { MOST_SWING, OTHER_BARS, newDrumTrack } from '../../src/core/drums';
import { newSong } from '../../src/core/song';
import type { Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 10, 11, 12);
// 120 BPM in 4/4: a bar is two seconds.
const base: Song = { ...newSong('Test', NOW), bpm: 120, beatsPerBar: 4 };
const section = (id: string, name: string, start: number, end: number) => ({ id, name, start, end });
const guitar: Track = { id: 'g', name: 'Guitar', volume: 1, pan: 0, muted: false, solo: false, clips: [{ id: 'k', takeId: 't', start: 0, offset: 0, length: 24 }] };

describe('beatParts', () => {
  const drums = newDrumTrack(base, NOW).drums!;

  it('is one beat for every bar in a song with no sections', () => {
    expect(beatParts({ ...base, tracks: [guitar] }, drums)).toEqual([{ key: OTHER_BARS, name: 'Every bar', title: 'Song beat', bars: 'Bars 1 to 12', silent: false }]);
  });

  it('lists each section with its bars, then the bars outside them', () => {
    const song = { ...base, tracks: [guitar], sections: [section('v', 'Verse', 0, 8), section('c', 'Chorus', 12, 16)] };
    const parts = beatParts(song, { ...drums, beats: { ...drums.beats, c: { steps: { kick: [0, 0] }, swing: 0 } } });
    expect(parts.map((p) => [p.name, p.title, p.bars, p.silent])).toEqual([
      ['Verse', 'Verse beat', 'Bars 1 to 4', false],
      ['Chorus', 'Chorus beat', 'Bars 7 and 8', true],
      ['Bars outside parts', 'Beat outside parts', '6 bars', false],
    ]);
  });

  it('says when a section has no bar of its own, and counts a fill or a second bar as a beat', () => {
    const song = { ...base, tracks: [guitar], sections: [section('a', 'Intro', 1, 1.5)] };
    expect(beatParts(song, drums)[0]!.bars).toBe('No bars');
    expect(beatParts(song, { beats: { a: { steps: {}, moreBars: [{ snare: [0, 1] }], swing: 0 } } })[0]!.silent).toBe(false);
    expect(beatParts(song, { beats: { a: { steps: {}, fill: { snare: [0, 1] }, swing: 0 } } })[0]!.silent).toBe(false);
  });
});

describe('playingLine', () => {
  const head = { key: 'v', bar: 9, inStretch: 1, stretchBars: 4 };
  it('says which bar of what is playing', () => {
    expect(playingLine(head, { sections: [] })).toBe('Playing bar 10');
    expect(playingLine(head, { sections: [section('v', 'Verse', 0, 8)] })).toBe('Playing the Verse, bar 2 of 4');
    expect(playingLine({ ...head, key: OTHER_BARS }, { sections: [section('v', 'Verse', 0, 8)] })).toBe('Playing the bars outside parts, bar 2 of 4');
  });
});

describe('swingControls', () => {
  it('turns from straight to the most, 5% at a time', () => {
    const k = swingControls(0.1).knobs[0]!;
    expect([k.min, k.max, k.shown(0), k.shown(k.value)]).toEqual([0, MOST_SWING, 'Straight', '10%']);
    expect(k.set(0.13)).toBe(0.15);
    expect(k.reset()).toBe(0);
  });
});
