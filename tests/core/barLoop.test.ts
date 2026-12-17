import { describe, expect, it } from 'vitest';
import { barsLabel, barsLoop, beatLoop } from '../../src/core/barLoop';
import { addBar, OTHER_BARS, newDrumTrack, withFill } from '../../src/core/drums';
import { addTake, addTrack, editSong, newSong, newTrack } from '../../src/core/song';
import type { Song, Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 12, 12);
// 120 bpm in 4/4: a bar is two seconds.
const BAR = 2;

function song(): Song {
  return editSong(newSong('Beat', NOW), { bpm: 120, beatsPerBar: 4 }, NOW);
}

function take(id: string, duration: number): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

/** A song with a drums track, and a recording to the end of `bars` bars so the drums have that many. */
function withDrums(bars: number, sections: Song['sections'] = []) {
  const t = take('guitar', bars * BAR);
  const guitar = newTrack('Guitar', NOW);
  guitar.clips = [{ id: 'c1', takeId: t.id, start: 0, offset: 0, length: bars * BAR }];
  const drums = newDrumTrack(song(), NOW);
  const s = { ...addTrack(addTrack(addTake(song(), t, NOW), guitar, NOW), drums, NOW), sections };
  return { s, drums: drums.drums! };
}

describe('beatLoop', () => {
  it('goes round a one-bar beat as that single bar', () => {
    const { s, drums } = withDrums(8);
    expect(beatLoop(s, drums, OTHER_BARS, false)).toEqual({ start: 0, end: BAR, first: 0, count: 1 });
  });

  it('goes round all the bars of a longer beat, whichever bar is open', () => {
    const { s, drums } = withDrums(8);
    const two = { ...drums, beats: { [OTHER_BARS]: addBar(drums.beats[OTHER_BARS], 0) } };
    expect(beatLoop(s, two, OTHER_BARS, false)).toEqual({ start: 0, end: 2 * BAR, first: 0, count: 2 });
  });

  it('is only as long as the stretch when the beat has more bars than the stretch', () => {
    const { s, drums } = withDrums(8, [{ id: 'v', name: 'Verse', start: 2 * BAR, end: 3 * BAR }]);
    let beat = drums.beats[OTHER_BARS];
    beat = addBar(addBar(beat, 0), 0);
    const loop = beatLoop(s, { ...drums, beats: { [OTHER_BARS]: beat, v: beat } }, 'v', false);
    expect(loop).toEqual({ start: 2 * BAR, end: 3 * BAR, first: 2, count: 1 });
  });

  it('starts at the section the beat belongs to', () => {
    const { s, drums } = withDrums(8, [{ id: 'c', name: 'Chorus', start: 4 * BAR, end: 8 * BAR }]);
    const loop = beatLoop(s, { ...drums, beats: { ...drums.beats, c: drums.beats[OTHER_BARS] } }, 'c', false);
    expect(loop).toEqual({ start: 4 * BAR, end: 5 * BAR, first: 4, count: 1 });
  });

  it('ends on the bar that plays the fill when the fill is shown', () => {
    const { s, drums } = withDrums(8, [{ id: 'v', name: 'Verse', start: 0, end: 4 * BAR }]);
    const beat = withFill(addBar(drums.beats[OTHER_BARS], 0), true);
    const loop = beatLoop(s, { ...drums, beats: { ...drums.beats, v: beat } }, 'v', true);
    expect(loop).toEqual({ start: 2 * BAR, end: 4 * BAR, first: 2, count: 2 });
  });

  it('ignores the fill when the beat has none', () => {
    const { s, drums } = withDrums(8);
    expect(beatLoop(s, drums, OTHER_BARS, true)).toEqual({ start: 0, end: BAR, first: 0, count: 1 });
  });

  it('is nothing when no bar plays the beat, or the song has no tempo', () => {
    const { s, drums } = withDrums(4, [{ id: 'v', name: 'Verse', start: 0, end: 4 * BAR }]);
    expect(beatLoop(s, drums, OTHER_BARS, false)).toBeNull();
    expect(beatLoop(editSong(s, { bpm: null }, NOW), drums, 'v', false)).toBeNull();
  });
});

describe('barsLoop', () => {
  it('covers whole bars from bar 1', () => {
    expect(barsLoop(song(), 2, 2)).toEqual({ start: 2 * BAR, end: 4 * BAR, first: 2, count: 2 });
  });

  it('is lined up with where bar 1 starts', () => {
    const s = editSong(song(), { barOne: 0.5 }, NOW);
    expect(barsLoop(s, 0, 1)).toEqual({ start: 0.5, end: 0.5 + BAR, first: 0, count: 1 });
  });

  it('never starts before the song does', () => {
    const s = editSong(song(), { barOne: 0.5 }, NOW);
    expect(barsLoop(s, -1, 1)?.start).toBe(0);
  });

  it('is nothing without a tempo or a bar', () => {
    expect(barsLoop(editSong(song(), { bpm: null }, NOW), 0, 1)).toBeNull();
    expect(barsLoop(song(), 0, 0)).toBeNull();
  });
});

describe('barsLabel', () => {
  it('numbers bars the way the screen does', () => {
    expect(barsLabel({ first: 0, count: 1 })).toBe('Bar 1');
    expect(barsLabel({ first: 2, count: 2 })).toBe('Bars 3 and 4');
    expect(barsLabel({ first: 0, count: 4 })).toBe('Bars 1 to 4');
  });
});
