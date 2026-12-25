import { describe, expect, it } from 'vitest';
import { MAX_FIT_SECONDS } from '../../src/core/fit';
import { barSeconds, beatSeconds } from '../../src/core/grid';
import { parseSong, removeClip, replaceClip, serializeSong } from '../../src/core/song';
import {
  atRecordedSpeed,
  canStretch,
  choiceOf,
  isRecordedSpeed,
  playStretched,
  recordedPart,
  speedLabel,
  nameWithSpeed,
  stretchBadge,
  stretchChoices,
  stretchEdge,
  stretchRefusal,
  stretchTo,
  stretchedTake,
} from '../../src/core/stretch';
import type { Clip, NoteEdit, Song } from '../../src/core/types';
import { clip, recording, stretchedTo, unstretched } from '../support/stretched';

const NOW = new Date(2026, 11, 24, 13);
const newId = () => 'n';
const clipIn = (song: Song, id = 'c') => song.tracks[0].clips.find((c) => c.id === id)!;
const part = recordedPart(unstretched(), clip)!;

describe('dragging an edge', () => {
  it('holds the other edge where it is and says how fast that plays the recording', () => {
    expect(stretchEdge(part, clip, 'end', 1)).toEqual({ start: 8, length: 5, speed: 0.8 });
    expect(stretchEdge(part, clip, 'end', -1)).toEqual({ start: 8, length: 3, speed: 4 / 3 });
    expect(stretchEdge(part, clip, 'start', -1)).toEqual({ start: 7, length: 5, speed: 0.8 });
    expect(stretchEdge(part, clip, 'start', 1)).toEqual({ start: 9, length: 3, speed: 4 / 3 });
  });

  it('goes no further than half speed and twice as fast', () => {
    expect(stretchEdge(part, clip, 'end', 50)).toEqual({ start: 8, length: 8, speed: 0.5 });
    expect(stretchEdge(part, clip, 'end', -50)).toEqual({ start: 8, length: 2, speed: 2 });
    expect(stretchEdge(part, clip, 'start', 50)).toEqual({ start: 10, length: 2, speed: 2 });
  });

  it("stops the front edge at the song's start", () => {
    expect(stretchEdge(part, { start: 1, length: 4 }, 'start', -3)).toEqual({ start: 0, length: 5, speed: 0.8 });
  });

  it('counts the speeds from the recording, not from how the clip is stretched already', () => {
    const song = stretchedTo(8);
    const again = recordedPart(song, clipIn(song))!;
    expect(again).toEqual({ take: recording, offset: 5, length: 4, speed: 0.5 });
    // Half speed already, so it can't be longer; twice as fast is a quarter of what it is now.
    expect(stretchEdge(again, clipIn(song), 'end', 1).length).toBe(8);
    expect(stretchEdge(again, clipIn(song), 'end', -50).length).toBe(2);
  });
});

describe('what a stretched clip plays', () => {
  it('is a take of its own from the recording, with its marks and words where they are heard', () => {
    const song = stretchedTo(5);
    const sound = song.takes.find((t) => t.id === 's1')!;
    expect(sound).toMatchObject({ name: 'Melody idea', duration: 5, made: true, db: 6, stretched: { takeId: 'vox', offset: 5, length: 4, speed: 0.8 } });
    expect(sound.marks).toEqual([{ id: 'm', at: 1.25, text: 'great line' }]);
    expect(sound.words!.map((w) => [w.text, w.at, w.length])).toEqual([['Porch', 0.625, 0.5], ['light', 3.75, 0.625]]);
    expect(song.takes.find((t) => t.id === 'vox')).toEqual(recording);
  });

  it('starts where the clip did, keeps its volume, and fades for as long as the fades now sound', () => {
    expect(clipIn(stretchedTo(5))).toEqual({ id: 'c', takeId: 's1', start: 8, offset: 0, length: 5, fadeIn: 0.625, fadeInShape: 'steep', fadeOut: 1.25, db: -2 });
  });

  it('holds the end when the front edge was dragged, wherever the clip has been moved meanwhile', () => {
    const song = unstretched();
    const to = stretchEdge(part, clip, 'start', -1);
    const sound = stretchedTake('s1', 'stretched/s1.m4a', part, to, NOW);
    expect(clipIn(playStretched(song, clip, to, sound, newId, NOW))).toMatchObject({ start: 7, length: 5 });
    const moved = replaceClip(song, { ...clip, start: 20 }, NOW);
    expect(clipIn(playStretched(moved, clip, to, sound, newId, NOW))).toMatchObject({ start: 19, length: 5 });
  });

  it('is left alone when the clip was trimmed or removed while the sound was made', () => {
    const to = stretchTo(part, clip, 5);
    const sound = stretchedTake('s1', 'stretched/s1.m4a', part, to, NOW);
    const trimmed = replaceClip(unstretched(), { ...clip, length: 3 }, NOW);
    expect(playStretched(trimmed, clip, to, sound, newId, NOW)).toBe(trimmed);
    const gone = removeClip(unstretched(), 'c', NOW);
    expect(playStretched(gone, clip, to, sound, newId, NOW)).toBe(gone);
  });

  it('is laid over the clip it reaches into', () => {
    const next: Clip = { id: 'd', takeId: 'vox', start: 12, offset: 30, length: 4 };
    const song = stretchedTo(6, 's1', unstretched({}, [clip, next]));
    expect(clipIn(song, 'd').start).toBeCloseTo(14, 1);
  });

  it('starts from the recording again when stretched again, and lets the first sound go', () => {
    const song = stretchedTo(6, 's2', stretchedTo(5));
    expect(song.takes.map((t) => t.id)).toEqual(['vox', 's2']);
    expect(song.takes[1].stretched).toEqual({ takeId: 'vox', offset: 5, length: 4, speed: 4 / 6 });
    expect(clipIn(song).fadeOut).toBeCloseTo(1.5);
  });

  it('is only its own part of the recording once the clip is trimmed or split', () => {
    const song = stretchedTo(5);
    const right = { ...clipIn(song), offset: 2.5, start: 10.5, length: 2.5 };
    expect(recordedPart(song, right)).toMatchObject({ offset: 7, length: 2, speed: 0.8 });
  });

  it('survives being saved and read back', () => {
    const song = stretchedTo(5);
    expect(parseSong(serializeSong(song)).takes).toEqual(song.takes);
  });
});

describe('back to the recorded speed', () => {
  it('plays the recording as it did, at the length it had', () => {
    const song = atRecordedSpeed(stretchedTo(5), clipIn(stretchedTo(5)), newId, NOW);
    expect(clipIn(song)).toEqual(clip);
    expect(song.takes).toEqual([recording]);
  });

  it('keeps the end where it is when the front edge was dragged back', () => {
    const song = stretchedTo(5);
    expect(clipIn(atRecordedSpeed(song, clipIn(song), newId, NOW, 9))).toMatchObject({ start: 9, length: 4 });
  });

  it('leaves a clip that is not stretched alone', () => {
    const song = unstretched();
    expect(atRecordedSpeed(song, clip, newId, NOW)).toBe(song);
  });

  it("has nothing to go back to once the recording is gone, and stretches the clip's own sound", () => {
    const whole = stretchedTo(5);
    const song = { ...whole, takes: whole.takes.filter((t) => t.id !== 'vox') };
    expect(recordedPart(song, clipIn(song))).toMatchObject({ take: { id: 's1' }, offset: 0, length: 5, speed: 1 });
    expect(atRecordedSpeed(song, clipIn(song), newId, NOW)).toBe(song);
  });
});

describe('notes changed by hand', () => {
  const edit = (start: number, end: number, more: Partial<NoteEdit> = {}): NoteEdit => ({ start, end, to: 62, drift: 0, vibrato: 2, ...more });
  const tune = { on: true, key: '', scale: 'major', strength: 1, speed: 1, notes: { vox: { edits: [edit(2, 3), edit(6, 7, { move: 0.4 })], splits: [6.5, 30] } } } as never;

  it('are changed in the stretched sound too, where those notes are in it', () => {
    const notes = stretchedTo(5, 's1', unstretched({ tune })).tracks[0].tune!.notes!;
    expect(notes.s1).toEqual({ edits: [edit(1.25, 2.5, { move: 0.5 })], splits: [1.875] });
    expect(notes.vox.edits).toHaveLength(2);
  });

  it('go back to the recording with the ones changed since, and leave nothing behind', () => {
    const song = stretchedTo(5, 's1', unstretched({ tune }));
    const track = song.tracks[0];
    const changed: Song = { ...song, tracks: [{ ...track, tune: { ...track.tune!, notes: { ...track.tune!.notes, s1: { edits: [edit(1.25, 2.5, { to: 65 })], splits: [] } } } }] };
    const notes = atRecordedSpeed(changed, clipIn(changed), newId, NOW).tracks[0].tune!.notes!;
    expect(notes).toEqual({ vox: { edits: [edit(2, 3), edit(6, 7, { to: 65 })], splits: [30] } });
  });
});

describe('Make it exactly', () => {
  const song = { bpm: 92, beatsPerBar: 4 };
  const bar = barSeconds(song);
  const of = (length: number) => stretchChoices(song, { ...part, length });

  it("offers the whole bars nearest the recording's own length, within the speeds allowed", () => {
    expect(of(4.86).map((c) => c.label)).toEqual(['1 bar', '2 bars', '3 bars']);
    expect(of(8 * bar).map((c) => c.label)).toEqual(['7 bars', '8 bars', '9 bars']);
    for (const c of [...of(4.86), ...of(2), ...of(30)]) expect(stretchTo(part, clip, c.length).speed).toBeGreaterThanOrEqual(0.5);
  });

  it('counts a short clip in beats, and offers nothing without a tempo', () => {
    expect(of(1)[0]).toEqual({ label: '1 beat', length: beatSeconds(song) });
    expect(of(1).every((c) => / beats?$/.test(c.label))).toBe(true);
    expect(stretchChoices({ bpm: null, beatsPerBar: 4 }, part)).toEqual([]);
  });

  it('says which one the clip is at', () => {
    expect(choiceOf(of(4.86), 2 * bar)).toBe('2 bars');
    expect(choiceOf(of(4.86), 4.86)).toBeNull();
  });
});

describe('what it says', () => {
  it('names the speed, and the ends of the range', () => {
    expect(stretchBadge(0.93)).toBe('93% speed');
    expect(stretchBadge(1)).toBe('As recorded');
    expect(nameWithSpeed({ name: 'Melody idea' })).toBe('Melody idea');
    expect(nameWithSpeed({ name: 'Melody idea', stretched: { takeId: 'vox', offset: 0, length: 4, speed: 0.93 } })).toBe('Melody idea, 93% speed');
    expect(stretchBadge(0.5)).toBe('Half speed, as slow as it goes');
    expect(stretchBadge(2)).toBe('Twice as fast, the most it goes');
    expect(speedLabel(0.996)).toBe('99.6%');
    expect(isRecordedSpeed(1.0002)).toBe(true);
  });

  it('refuses a clip too long to stretch, and tracks with nothing recorded by the person', () => {
    expect(stretchRefusal(part)).toBeNull();
    expect(stretchRefusal({ ...part, length: MAX_FIT_SECONDS + 1 })).toContain('10 minutes');
    expect([{}, { drums: {} }, { notes: {} }, { reference: true }].map((t) => canStretch(t as never))).toEqual([true, false, false, false]);
  });
});
