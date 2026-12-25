import { describe, expect, it } from 'vitest';
import { mixPeaks, pictureFiles, songPicture, tileBars } from '../../src/core/mixPeaks';
import { addClip, addTake, addTrack, editTrack, newSong, newTrack } from '../../src/core/song';
import type { Song, Take } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const NOW = new Date(2026, 11, 11, 12);

function take(id: string): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration: 1, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

/** A song with one track per entry of `clips`, each holding one clip of the take it names. */
function songOf(...clips: { takeId: string; start: number; length: number; offset?: number }[]): Song {
  let s = newSong('Song', NOW);
  clips.forEach((c, i) => {
    const t = { ...newTrack(`Track ${i + 1}`, NOW), id: `t${i}` };
    s = addClip(addTrack(addTake(s, take(c.takeId), NOW), t, NOW), t.id, { id: `c${i}`, takeId: c.takeId, start: c.start, offset: c.offset ?? 0, length: c.length }, NOW);
  });
  return s;
}

const B = 0.5;

describe('mixPeaks', () => {
  it('is nothing for a song with no clips', () => {
    expect(mixPeaks(newSong('Song', NOW), {}, B)).toEqual([]);
  });

  it('places a clip where it starts on the timeline and reads its recording from its offset', () => {
    const s = songOf({ takeId: 'a', start: 1, length: 1, offset: 0.5 });
    expect(mixPeaks(s, { 'audio/a.m4a': [0.1, 0.2, 0.3, 0.4] }, B)).toEqual([0, 0, 0.2, 0.3]);
  });

  it('adds layers as power, so two equal layers are louder than one but not double', () => {
    const s = songOf({ takeId: 'a', start: 0, length: 1 }, { takeId: 'b', start: 0, length: 1 });
    const [first] = mixPeaks(s, { 'audio/a.m4a': [0.3, 0.3], 'audio/b.m4a': [0.4, 0.4] }, B);
    expect(first).toBeCloseTo(0.5);
  });

  it('never goes past 1', () => {
    const s = songOf({ takeId: 'a', start: 0, length: 1 }, { takeId: 'b', start: 0, length: 1 });
    expect(Math.max(...mixPeaks(s, { 'audio/a.m4a': [0.9, 0.9], 'audio/b.m4a': [0.9, 0.9] }, B))).toBe(1);
  });

  it('leaves out a muted track and a recording whose levels could not be read', () => {
    const s0 = songOf({ takeId: 'a', start: 0, length: 1 }, { takeId: 'b', start: 0, length: 1 });
    const s = editTrack(s0, 't0', { muted: true }, NOW);
    expect(mixPeaks(s, { 'audio/a.m4a': [0.9, 0.9] }, B)).toEqual([0, 0]);
    expect(mixPeaks(s0, { 'audio/a.m4a': [0.2, 0.2] }, B)).toEqual([0.2, 0.2]);
  });

  it("scales a track by its level", () => {
    const s = editTrack(songOf({ takeId: 'a', start: 0, length: 1 }), 't0', { volume: 0.5 }, NOW);
    expect(mixPeaks(s, { 'audio/a.m4a': [0.8, 0.8] }, B)).toEqual([0.4, 0.4]);
  });
});

describe('tileBars', () => {
  it('takes the loudest value in each stretch, scaled to the loudest bar', () => {
    expect(tileBars([0.1, 0.4, 0.2, 0.2, 0.8, 0.1], 3)).toEqual([0.5, 0.25, 1]);
  });

  it('keeps a quiet stretch as a short bar', () => {
    expect(tileBars([0, 0, 1, 1], 2)).toEqual([0.18, 1]);
  });

  it('draws nothing for no peaks or silence', () => {
    expect(tileBars([], 6)).toEqual([]);
    expect(tileBars([0, 0, 0], 3)).toEqual([]);
  });

  it('gives each bar at least one value when there are fewer peaks than bars', () => {
    expect(tileBars([0.5, 1], 4)).toHaveLength(4);
  });
});

describe("a song's picture", () => {
  it('is its mix, from each recording once', () => {
    const s = songOf({ takeId: 'a', start: 0, length: 0.5 }, { takeId: 'b', start: 0.5, length: 0.5 });
    expect(pictureFiles(s)).toEqual(['audio/a.m4a', 'audio/b.m4a']);
    const twice = songOf({ takeId: 'a', start: 0, length: 0.5 }, { takeId: 'a', start: 0.5, length: 0.5 });
    expect(pictureFiles(twice)).toEqual(['audio/a.m4a']);
    const levels = { 'audio/a.m4a': new Array<number>(40).fill(0.4), 'audio/b.m4a': new Array<number>(40).fill(0.8) };
    expect(songPicture(s, levels)).toEqual(mixPeaks(s, levels));
  });

  it('is the latest take before any track plays one, and nothing with nothing recorded', () => {
    const s = addTake(addTake(newSong('Song', NOW), take('a'), NOW), take('b'), NOW);
    expect(pictureFiles(s)).toEqual(['audio/b.m4a']);
    expect(songPicture(s, { 'audio/b.m4a': [0.1, 0.2] })).toEqual([0.1, 0.2]);
    expect(songPicture(s, {})).toEqual([]);
    expect(pictureFiles(newSong('Song', NOW))).toEqual([]);
    expect(songPicture(newSong('Song', NOW), {})).toEqual([]);
  });
});

describe('Real room', () => {
  it('changes nothing in the picture: the clips are drawn, not the room', () => {
    const s = songInARoom();
    expect(pictureFiles(s)).toEqual(['audio/vox.m4a']);
    const levels = { 'audio/vox.m4a': Array.from({ length: 200 }, () => 0.5) };
    expect(mixPeaks(s, levels)).toEqual(mixPeaks(songInARoom({ room: undefined }), levels));
  });
});
