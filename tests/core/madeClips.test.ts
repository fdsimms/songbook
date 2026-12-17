import { describe, expect, it } from 'vitest';
import { OTHER_BARS, drumPlan, drumTakeId, drumsPlaced, drumsRunOn, editBeat, newDrumTrack, placeDrums } from '../../src/core/drums';
import { moveMade, playedOf, rebindMade } from '../../src/core/madeClips';
import { laidOver } from '../../src/core/overlap';
import { addTake, addTrack, editSong, newSong, newTrack, parseSong, replaceClip, serializeSong } from '../../src/core/song';
import { splitClip, trimEnd, trimStart } from '../../src/core/timeline';
import type { Clip, Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 17, 12);
// 120 bpm in 4/4: a bar is two seconds.
const BAR = 2;

function songWithBars(bars: number): Song {
  const length = bars * BAR;
  const base = editSong(newSong('Beat', NOW), { bpm: 120, beatsPerBar: 4 }, NOW);
  const take = { id: 'g', file: 'audio/g.m4a', name: 'g', duration: length, recordedAt: NOW.toISOString(), starred: false, note: '' };
  const guitar = { ...newTrack('Guitar', NOW), clips: [{ id: 'c1', takeId: 'g', start: 0, offset: 0, length }] };
  return addTrack(addTake(base, take, NOW), guitar, NOW);
}

function withDrums(s: Song): { s: Song; track: Track } {
  const track = newDrumTrack(s, NOW);
  return { s: addTrack(s, track, NOW), track };
}

const clipOf = (s: Song, id: string): Track => s.tracks.find((t) => t.id === id)!;

describe('a made track\'s clips', () => {
  it('are windows: moving one slides it along the song and plays the sound from where it now is', () => {
    const clip: Clip = { id: 'a', takeId: 't', start: 0, offset: 0, length: 4 };
    expect(moveMade(clip, 2, 10)).toEqual({ ...clip, start: 2, offset: 2 });
    // Not before the song's start, and not past the end of the sound.
    expect(moveMade(clip, -3, 10)).toEqual(clip);
    expect(moveMade(clip, 99, 10)).toEqual({ ...clip, start: 6, offset: 6 });
  });

  it('stay windows when trimmed or split', () => {
    const clip: Clip = { id: 'a', takeId: 't', start: 4, offset: 4, length: 8 };
    const front = trimStart(clip, 2);
    expect([front.start, front.offset, front.length]).toEqual([6, 6, 6]);
    const back = trimEnd(clip, { duration: 20 }, -3);
    expect([back.start, back.offset, back.length]).toEqual([4, 4, 5]);
    const [first, second] = splitClip(clip, 8, 'b')!;
    expect([first.start, first.offset, first.length, second.start, second.offset, second.length]).toEqual([4, 4, 4, 8, 8, 4]);
  });
});

describe('placing drums on a track with edited clips', () => {
  it('puts one clip over the whole song on a track with none, with how much it plays written on the take', () => {
    const { s, track } = withDrums(songWithBars(4));
    const plan = drumPlan(s, track)!;
    const placed = placeDrums(s, track.id, plan, 'drums/a.m4a', NOW);
    expect(clipOf(placed, track.id).clips).toEqual([{ id: `${drumTakeId(plan.key)}-clip`, takeId: drumTakeId(plan.key), start: 0, offset: 0, length: plan.played }]);
    expect(placed.takes.find((t) => t.id === drumTakeId(plan.key))?.played).toBe(plan.played);
    expect(playedOf(placed, clipOf(placed, track.id))).toBe(plan.played);
  });

  it('keeps the clips where they were put when the beats change, and finds them placed', () => {
    let { s, track } = withDrums(songWithBars(4));
    const first = drumPlan(s, track)!;
    s = placeDrums(s, track.id, first, 'drums/a.m4a', NOW);
    // Cut the drums out of the second bar, so there are two windows.
    const [a, b] = splitClip(clipOf(s, track.id).clips[0], 2, 'b')!;
    const cut = { ...b, start: 4, offset: 4, length: first.played - 4 };
    s = { ...s, tracks: s.tracks.map((t) => (t.id === track.id ? { ...t, clips: [a, cut] } : t)) };
    const trimmed = clipOf(s, track.id);
    expect(drumsPlaced(s, trimmed, first)).toBe(true);
    // A different beat makes different drums.
    const edited = editBeat(s, track.id, OTHER_BARS, (beat) => ({ ...beat, swing: 0.3 }), NOW);
    const second = drumPlan(edited, clipOf(edited, track.id))!;
    expect(second.key).not.toBe(first.key);
    expect(drumsPlaced(edited, clipOf(edited, track.id), second)).toBe(false);
    const again = placeDrums(edited, track.id, second, 'drums/b.m4a', NOW);
    const clips = clipOf(again, track.id).clips;
    expect(clips.map((c) => [c.id, c.takeId, c.start, c.offset, c.length])).toEqual(trimmed.clips.map((c) => [c.id, drumTakeId(second.key), c.start, c.offset, c.length]));
    expect(drumsPlaced(again, clipOf(again, track.id), second)).toBe(true);
  });
});

describe('rebindMade', () => {
  const song = (played: number): Pick<Song, 'takes'> => ({ takes: [{ id: 'old', file: 'f', name: 'Drums', duration: played + 10, played, recordedAt: '', starred: false, note: '', made: true }] });
  const clip = (id: string, start: number, length: number): Clip => ({ id, takeId: 'old', start, offset: start, length });

  it('makes a last clip that reached the end of the old sound reach the end of the new one', () => {
    const out = rebindMade(song(8), { clips: [clip('a', 0, 2), clip('b', 4, 4)] }, 'new', 12);
    expect(out.map((c) => [c.id, c.takeId, c.start, c.offset, c.length])).toEqual([['a', 'new', 0, 0, 2], ['b', 'new', 4, 4, 8]]);
  });

  it('keeps a last clip that was trimmed short where it ended', () => {
    const out = rebindMade(song(8), { clips: [clip('a', 0, 5)] }, 'new', 12);
    expect(out.map((c) => c.length)).toEqual([5]);
  });

  it('cuts clips short where the new sound ends, and drops what starts past it', () => {
    const out = rebindMade(song(8), { clips: [clip('a', 0, 3), clip('b', 4, 2), clip('c', 6, 2)] }, 'new', 5);
    expect(out.map((c) => [c.id, c.length])).toEqual([['a', 3], ['b', 1]]);
  });

  it('plays all of the new sound when no clip is left', () => {
    expect(rebindMade(song(8), { clips: [clip('a', 6, 2)] }, 'new', 4)).toEqual([{ id: 'new-clip', takeId: 'new', start: 0, offset: 0, length: 4 }]);
    expect(rebindMade(song(8), { clips: [] }, 'new', 4)).toEqual([{ id: 'new-clip', takeId: 'new', start: 0, offset: 0, length: 4 }]);
  });

  it('reads the one whole clip of a sound made before the take said how much it plays as reaching its end', () => {
    const old = { takes: [{ id: 'old', file: 'f', name: 'Drums', duration: 20, recordedAt: '', starred: false, note: '', made: true as const }] };
    expect(rebindMade(old, { clips: [clip('a', 0, 8)] }, 'new', 12).map((c) => c.length)).toEqual([12]);
  });
});

describe('the run-on', () => {
  it('goes on after a last clip that reaches the end of the bars, and not after one trimmed short or before another', () => {
    let { s, track } = withDrums(songWithBars(4));
    const plan = drumPlan(s, track)!;
    s = placeDrums(s, track.id, plan, 'drums/a.m4a', NOW);
    const whole = clipOf(s, track.id).clips[0];
    const [a, b] = splitClip(whole, 2, 'b')!;
    const split = { ...s, tracks: s.tracks.map((t) => (t.id === track.id ? { ...t, clips: [a, b] } : t)) };
    const running = clipOf(drumsRunOn(split), track.id).clips;
    expect(running.map((c) => c.id)).toEqual([a.id, 'b', 'b-on']);
    const short = { ...s, tracks: s.tracks.map((t) => (t.id === track.id ? { ...t, clips: [{ ...whole, length: BAR }] } : t)) };
    expect(drumsRunOn(short)).toBe(short);
  });
});

describe('the song file', () => {
  it('keeps how much of a made sound plays', () => {
    let { s, track } = withDrums(songWithBars(2));
    s = placeDrums(s, track.id, drumPlan(s, track)!, 'drums/a.m4a', NOW);
    const back = parseSong(serializeSong(s));
    expect(back.takes.find((t) => t.made)?.played).toBe(s.takes.find((t) => t.made)?.played);
  });
});

describe('laying a moved clip over another on a made track', () => {
  it('cuts the clip under it, and both stay windows', () => {
    const { s, track } = withDrums(songWithBars(4));
    const plan = drumPlan(s, track)!;
    const placed = placeDrums(s, track.id, plan, 'drums/a.m4a', NOW);
    const [a, b] = splitClip(clipOf(placed, track.id).clips[0], 2, 'b')!;
    const apart = { ...placed, tracks: placed.tracks.map((t) => (t.id === track.id ? { ...t, clips: [{ ...a, length: 1 }, b] } : t)) };
    const moved = moveMade(clipOf(apart, track.id).clips[0], 1.5, plan.played);
    const laid = laidOver(replaceClip(apart, moved, NOW), [moved.id], () => 'cut');
    const clips = clipOf(laid, track.id).clips;
    // The one moved to 1.5 to 2.5 takes the front half second off the one that started at 2.
    expect(clips.map((c) => [Math.round(c.start * 100) / 100, Math.round(c.length * 100) / 100]).sort((x, y) => x[0] - y[0])[0]).toEqual([1.5, 1]);
    expect(clips.some((c) => Math.abs(c.start - 2.5) < 0.05)).toBe(true);
    expect(clips.every((c) => Math.abs(c.offset - c.start) < 1e-6)).toBe(true);
    expect(drumsPlaced(laid, clipOf(laid, track.id), plan)).toBe(true);
  });
});
