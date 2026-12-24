import { describe, expect, it } from 'vitest';
import { clickGridOf, snapGridOf } from '../../src/core/grid';
import {
  loopAfterMove,
  sameLoop,
  addSection,
  chosenPass,
  dragSectionEdge,
  FADE_STEPS,
  fadeGain,
  LOOP_EDGE,
  PASS_FADE,
  passClip,
  loopClicks,
  loopEntry,
  loopPasses,
  loopSegments,
  loopTime,
  nextPassStart,
  MIX_LOOP_ID,
  mixLoop,
  moveSection,
  moveSectionEdge,
  withFades,
  fadeInAt,
  SEEK_FADE,
  newSection,
  nextSectionName,
  passesOf,
  passName,
  snapToBeat,
  songSegments,
  splitPasses,
  switchPass,
  passLengthOf,
} from '../../src/core/loop';
import { newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import { mergeSong } from '../../src/core/merge';
import type { ScheduledClip } from '../../src/core/timeline';
import type { Clip, Section, Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);

function section(id: string, name: string, start: number, end: number): Section {
  return { id, name, start, end };
}
function passTake(id: string, pass: number, at: number, duration: number): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '', loop: { id: 'L', pass, at } };
}

describe('loopEntry', () => {
  const loop = { start: 10, end: 20 };
  it('starts at the loop start unless resuming', () => {
    expect(loopEntry(loop, 14, false)).toBe(10);
  });
  it('resumes from the playhead when it is inside the loop', () => {
    expect(loopEntry(loop, 14, true)).toBe(14);
    expect(loopEntry(loop, 10, true)).toBe(10);
  });
  it('starts at the loop start when the playhead is outside it', () => {
    expect(loopEntry(loop, 4, true)).toBe(10);
    expect(loopEntry(loop, 20, true)).toBe(10);
  });
});

describe('moving the playhead while a loop plays', () => {
  const verse = { start: 8, end: 16 };

  it('stays in the loop from anywhere inside it, and leaves it from outside', () => {
    expect(loopAfterMove(verse, 8)).toBe(verse);
    expect(loopAfterMove(verse, 15.9)).toBe(verse);
    expect(loopAfterMove(verse, 16)).toBeNull();
    expect(loopAfterMove(verse, 2)).toBeNull();
    expect(loopAfterMove(null, 2)).toBeNull();
  });

  it('knows a loop of the same stretch by where it goes, not what it is called', () => {
    expect(sameLoop({ ...verse }, verse)).toBe(true);
    expect(sameLoop({ start: 8, end: 15 }, verse)).toBe(false);
    expect(sameLoop(null, verse)).toBe(false);
    expect(sameLoop(null, null)).toBe(true);
  });
});

describe('sections', () => {
  it('names new sections Verse, Chorus, Bridge, then by number', () => {
    let s = newSong('T', NOW);
    const names: string[] = [];
    for (let i = 0; i < 5; i++) {
      const sec = newSection(s, i * 10, NOW);
      names.push(sec.name);
      s = addSection(s, sec, NOW);
    }
    expect(names).toEqual(['Verse', 'Chorus', 'Bridge', 'Section 4', 'Section 5']);
  });

  it('starts a new section on the beat and makes it four bars long', () => {
    const s = { ...newSong('T', NOW), bpm: 120, beatsPerBar: 4 };
    const sec = newSection(s, 3.1, NOW);
    expect(sec.start).toBe(3);
    expect(sec.end).toBe(11);
  });

  it('makes a section eight seconds long with no tempo, snapping to half seconds', () => {
    const sec = newSection(newSong('T', NOW), 3.1, NOW);
    expect(sec.start).toBe(3);
    expect(sec.end).toBe(11);
    expect(snapToBeat(-2, { bpm: null, beatsPerBar: 4 })).toBe(0);
  });

  it('keeps sections in timeline order', () => {
    let s = newSong('T', NOW);
    s = addSection(s, section('b', 'Chorus', 20, 30), NOW);
    s = addSection(s, section('a', 'Verse', 0, 10), NOW);
    expect(s.sections.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('never lets a section get shorter than a beat or start before 0', () => {
    const sec = section('a', 'Verse', 1, 3);
    expect(moveSectionEdge(sec, 'start', -5, 120).start).toBe(0);
    expect(moveSectionEdge(sec, 'start', 10, 120).start).toBe(2.5);
    expect(moveSectionEdge(sec, 'end', -10, 120).end).toBe(1.5);
    expect(moveSection(sec, -4)).toEqual({ ...sec, start: 0, end: 2 });
  });

  it('drags an edge onto the nearest beat, or freely with Snap off, within the section limits', () => {
    const sec = section('a', 'Verse', 2, 6);
    // 120 bpm: a beat is half a second.
    const beats = snapGridOf({ bpm: 120, beatsPerBar: 4 }, 'beat');
    expect(dragSectionEdge(sec, 'end', 0.6, 120, beats).end).toBe(6.5);
    expect(dragSectionEdge(sec, 'end', 0.6, 120, null).end).toBeCloseTo(6.6);
    expect(dragSectionEdge(sec, 'start', -9, 120, beats).start).toBe(0);
    // Dragged past the other edge, it stops one beat short.
    expect(dragSectionEdge(sec, 'end', -9, 120, beats).end).toBe(2.5);
    // Onto the picked value, counted from bar 1: bars from 0.25 s are at 4.25, 6.25...
    expect(dragSectionEdge(sec, 'end', 0.6, 120, snapGridOf({ bpm: 120, beatsPerBar: 4, barOne: 0.25 }, 'bar')).end).toBe(6.25);
  });

  it('round-trips through the file and drops a section with no length', () => {
    const s = { ...newSong('T', NOW), sections: [section('a', 'Verse', 0, 8)] };
    expect(parseSong(serializeSong(s)).sections).toEqual(s.sections);
    const raw = JSON.parse(serializeSong(s));
    raw.sections.push({ id: 'b', name: 'Bad', start: 5, end: 5 });
    expect(parseSong(JSON.stringify(raw)).sections.map((x) => x.id)).toEqual(['a']);
    delete raw.sections;
    expect(parseSong(JSON.stringify(raw)).sections).toEqual([]);
  });

  it('keeps a take loop marker through the file, and leaves plain takes without one', () => {
    const s = { ...newSong('T', NOW), takes: [passTake('p1', 1, 2, 10)] };
    expect(parseSong(serializeSong(s)).takes[0].loop).toEqual({ id: 'L', pass: 1, at: 2 });
    const plain = { ...s, takes: [{ ...s.takes[0], loop: undefined }] };
    expect('loop' in parseSong(serializeSong(plain)).takes[0]).toBe(false);
  });

  it('merges sections added on two devices', () => {
    const base = newSong('T', NOW);
    const ours = { ...base, sections: [section('a', 'Verse', 0, 8)] };
    const theirs = { ...base, sections: [section('b', 'Chorus', 8, 16)] };
    expect(mergeSong(base, ours, theirs).sections.map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('the unrolled loop', () => {
  const loop = { start: 10, end: 18 };

  it('maps run time back onto the loop', () => {
    expect(loopTime(9, loop)).toEqual({ time: 9, pass: 0 });
    expect(loopTime(10, loop)).toEqual({ time: 10, pass: 1 });
    expect(loopTime(19, loop)).toEqual({ time: 11, pass: 2 });
    expect(loopTime(26, loop)).toEqual({ time: 10, pass: 3 });
  });

  it('hands the engine ten minutes of passes, between 2 and 200', () => {
    expect(loopPasses(loop)).toBe(75);
    expect(loopPasses({ start: 0, end: 500 })).toBe(2);
    expect(loopPasses({ start: 0, end: 1 })).toBe(200);
    expect(loopPasses({ start: 5, end: 5 })).toBe(0);
  });

  it('plays the song straight through as one segment per clip', () => {
    const schedule: ScheduledClip[] = [{ trackId: 't', file: 'a', start: 2, offset: 1, length: 5, fadeIn: 0, fadeOut: 0 }];
    expect(songSegments(schedule)).toEqual([{ clip: 0, at: 2, offset: 1, length: 5 }]);
  });

  it('repeats the part of each clip inside the loop, after what plays before it', () => {
    const schedule: ScheduledClip[] = [
      { trackId: 't', file: 'a', start: 6, offset: 1, length: 8, fadeIn: 0, fadeOut: 0 }, // 6..14: crosses the loop's start
      { trackId: 't', file: 'b', start: 20, offset: 0, length: 4, fadeIn: 0, fadeOut: 0 }, // after the loop: never plays
    ];
    // The first pass carries on from before the loop; the later ones start mid-sound where the wrap cuts the clip.
    expect(loopSegments(schedule, loop, 3)).toEqual([
      { clip: 0, at: 6, offset: 1, length: 4 },
      { clip: 0, at: 10, offset: 5, length: 4 },
      { clip: 0, at: 18, offset: 5, length: 4, cutIn: true },
      { clip: 0, at: 26, offset: 5, length: 4, cutIn: true },
    ]);
  });

  it("ramps a clip the loop's wrap cuts, in and out, so going round doesn't click", () => {
    // 8..22 runs across the whole loop (10..18): every pass is cut at both ends.
    const schedule: ScheduledClip[] = [{ trackId: 't', file: 'a', start: 8, offset: 0, length: 14, fadeIn: 0, fadeOut: 0 }];
    const faded = withFades(loopSegments(schedule, loop, 2), schedule);
    // Before the loop it plays straight; the first pass then ramps out at the end only; the second ramps in and out.
    expect(faded.every((s) => !('cutIn' in s) && !('cutOut' in s))).toBe(true);
    const pass2 = faded.filter((s) => s.at >= 18);
    expect(pass2[0]).toMatchObject({ at: 18, offset: 2, gainFrom: 0, gainTo: 1 });
    expect(pass2[0].length).toBeCloseTo(LOOP_EDGE, 9);
    expect(pass2[pass2.length - 1]).toMatchObject({ gainFrom: 1, gainTo: 0 });
    expect(pass2[pass2.length - 1].length).toBeCloseTo(LOOP_EDGE, 9);
    expect(pass2[pass2.length - 1].at + LOOP_EDGE).toBeCloseTo(26, 9);
    const pass1 = faded.filter((s) => s.at >= 10 && s.at < 18);
    expect(pass1[0]).toMatchObject({ at: 10, offset: 2 });
    expect(pass1[0].gainFrom).toBeUndefined();
    expect(pass1[pass1.length - 1]).toMatchObject({ gainFrom: 1, gainTo: 0 });
  });

  it("leaves a clip inside the loop as it is", () => {
    const schedule: ScheduledClip[] = [{ trackId: 't', file: 'a', start: 11, offset: 0, length: 3, fadeIn: 0, fadeOut: 0 }];
    expect(withFades(loopSegments(schedule, loop, 2), schedule)).toEqual([
      { clip: 0, at: 11, offset: 0, length: 3 },
      { clip: 0, at: 19, offset: 0, length: 3 },
    ]);
  });

  it('clicks the count-in, then the loop beats once per pass', () => {
    const { startAt, clicks } = loopClicks({ grid: clickGridOf({ bpm: 120, beatsPerBar: 2 }), loop: { start: 4, end: 5 }, countInBars: 1, metronome: true, passes: 2 });
    expect(startAt).toBe(3);
    expect(clicks).toEqual([
      { time: 3, accent: true },
      { time: 3.5, accent: false },
      { time: 4, accent: true },
      { time: 4.5, accent: false },
      { time: 5, accent: true },
      { time: 5.5, accent: false },
    ]);
  });

  it('clicks only the count-in with the metronome off, and nothing without a tempo', () => {
    expect(loopClicks({ grid: clickGridOf({ bpm: 120, beatsPerBar: 2 }), loop, countInBars: 1, metronome: false }).clicks).toHaveLength(2);
    expect(loopClicks({ grid: clickGridOf({ bpm: null, beatsPerBar: 4 }), loop, countInBars: 1, metronome: true })).toEqual({ startAt: 10, clicks: [] });
  });
});

describe('splitPasses', () => {
  const loop = { start: 10, end: 18 };
  // Recording started with a 2 second count-in at run time 8; 0.1 s of delay, so the file's time 0 was
  // performed at 7.9 and pass k begins 2.1 + 8k seconds into the file.
  const base = { firstSampleAt: 8, delay: 0.1, loop };

  it('cuts one piece per pass, the first keeping the count-in', () => {
    const pieces = splitPasses({ ...base, duration: 20 });
    expect(pieces.map((p) => [p.pass, p.from, p.length, p.complete])).toEqual([
      [1, 0, expect.closeTo(10.1), true],
      [2, expect.closeTo(10.1), expect.closeTo(8), true],
      [3, expect.closeTo(18.1), expect.closeTo(1.9), false],
    ]);
    expect(pieces[0].clip).toEqual({ start: 10, offset: expect.closeTo(2.1), length: expect.closeTo(8) });
    expect(pieces[0].at).toBeCloseTo(2.1);
    expect(pieces[1].clip).toEqual({ start: 10, offset: 0, length: expect.closeTo(8) });
    expect(pieces[2].clip).toEqual({ start: 10, offset: 0, length: expect.closeTo(1.9) });
  });

  it('keeps every recorded second in exactly one piece', () => {
    const pieces = splitPasses({ ...base, duration: 37.3 });
    expect(pieces.reduce((n, p) => n + p.length, 0)).toBeCloseTo(37.3);
    for (let i = 1; i < pieces.length; i++) expect(pieces[i].from).toBeCloseTo(pieces[i - 1].from + pieces[i - 1].length);
  });

  it('keeps a one-pass recording stopped just after the pass ended as pass 1', () => {
    // Loop 2 begins 10.1 s into the file; stopping 0.1 s later leaves too little for a piece of its own.
    const pieces = splitPasses({ ...base, duration: 10.2 });
    expect(pieces).toHaveLength(1);
    expect(pieces[0].pass).toBe(1);
    expect(pieces[0].complete).toBe(true);
    expect(pieces[0].clip).toEqual({ start: 10, offset: expect.closeTo(2.1), length: expect.closeTo(8) });
    expect(chosenPass(pieces)?.pass).toBe(1);
  });

  it('leaves a moment past the last pass with that pass', () => {
    const pieces = splitPasses({ ...base, duration: 18.2 });
    expect(pieces).toHaveLength(2);
    expect(pieces[1].length).toBeCloseTo(8.1);
    expect(pieces[1].complete).toBe(true);
    expect(pieces[1].clip?.length).toBeCloseTo(8);
  });

  it('keeps a recording stopped during the count-in as one piece with no clip', () => {
    expect(splitPasses({ ...base, duration: 1.5 })).toEqual([{ pass: 1, from: 0, length: 1.5, at: expect.closeTo(2.1), clip: null, complete: false }]);
  });

  it('chooses the last complete pass, or the longest sung one', () => {
    expect(chosenPass(splitPasses({ ...base, duration: 20 }))?.pass).toBe(2);
    expect(chosenPass(splitPasses({ ...base, duration: 6 }))?.pass).toBe(1);
    expect(chosenPass(splitPasses({ ...base, duration: 1.5 }))).toBeNull();
  });

  it('names passes', () => {
    expect(passName('Chorus', 3)).toBe('Chorus, pass 3');
  });
});

describe('switching a clip between passes', () => {
  const p1 = passTake('p1', 1, 2.1, 10.1);
  const p2 = passTake('p2', 2, 0, 8);
  const clip: Clip = { id: 'c', takeId: 'p1', start: 10, offset: 2.1, length: 8 };

  it('plays the same moment of the other pass at the same place', () => {
    expect(switchPass(clip, p1, p2, 8)).toEqual({ ...clip, takeId: 'p2', offset: 0, length: 8 });
    expect(switchPass({ ...clip, takeId: 'p2', offset: 0 }, p2, p1, 8)).toEqual({ ...clip, offset: expect.closeTo(2.1) });
  });

  it('keeps a trim made on the clip', () => {
    const trimmed = { ...clip, start: 11, offset: 3.1, length: 6 };
    expect(switchPass(trimmed, p1, p2, 8)).toEqual({ ...trimmed, takeId: 'p2', offset: expect.closeTo(1), length: 6 });
  });

  it('cuts the clip to fit a shorter pass', () => {
    const short = passTake('p3', 3, 0, 1.9);
    expect(switchPass(clip, p1, short, 8)).toEqual({ ...clip, takeId: 'p3', offset: 0, length: 1.9 });
  });

  it('grows back to the whole pass after a short one', () => {
    const short = passTake('p3', 3, 0, 1.9);
    expect(passLengthOf([p1, p2, short])).toBeCloseTo(8);
    const onShort = switchPass(clip, p1, short, 8)!;
    expect(switchPass(onShort, short, p2, 8)).toEqual({ ...clip, takeId: 'p2', offset: 0, length: 8 });
  });

  it('lists the passes of one recording in order', () => {
    const other = { ...passTake('x', 1, 0, 3), loop: { id: 'M', pass: 1, at: 0 } };
    const s = { ...newSong('T', NOW), takes: [p2, other, p1] };
    expect(passesOf(s, 'p2').map((t) => t.id)).toEqual(['p1', 'p2']);
    expect(passesOf({ ...s, takes: [{ ...p1, loop: undefined }] }, 'p1')).toEqual([]);
  });
});

describe('withFades', () => {
  const faded: ScheduledClip = { trackId: 't', file: 'a', start: 10, offset: 2, length: 6, fadeIn: 1, fadeOut: 2 };

  it('leaves a clip with no fades as one segment', () => {
    const plain: ScheduledClip = { ...faded, fadeIn: 0, fadeOut: 0 };
    expect(withFades(songSegments([plain]), [plain])).toEqual([{ clip: 0, at: 10, offset: 2, length: 6 }]);
  });

  it('ramps up over the fade in and down over the fade out, and plays the middle as recorded', () => {
    const out = withFades(songSegments([faded]), [faded]);
    expect(out).toHaveLength(FADE_STEPS * 2 + 1);
    expect(out[0]).toMatchObject({ at: 10, offset: 2, gainFrom: 0 });
    expect(out[FADE_STEPS - 1].gainTo).toBeCloseTo(1);
    expect(out[FADE_STEPS]).toEqual({ clip: 0, at: 11, offset: 3, length: 3 });
    expect(out[out.length - 1].gainTo).toBeCloseTo(0);
    // The pieces cover the clip end to end, with no gap or overlap.
    let at = 10;
    for (const s of out) {
      expect(s.at).toBeCloseTo(at);
      at += s.length;
    }
    expect(at).toBeCloseTo(16);
  });

  it('follows an equal-power curve, so halfway through a fade is louder than half', () => {
    expect(fadeGain(faded, 2.5)).toBeCloseTo(Math.SQRT1_2);
    expect(fadeGain(faded, 5)).toBe(1);
  });

  it("fades a loop pass where the clip itself fades, and only briefly where the wrap cuts it", () => {
    // The loop covers 12..14, the clip's middle: its passes don't fade, though the part before does, except
    // for the short ramp where each pass is cut at the loop's end and (after the first) begins mid-sound.
    const out = withFades(loopSegments([faded], { start: 12, end: 14 }, 2), [faded]);
    const round = (v: number) => Math.round(v * 1e6) / 1e6;
    expect(out.filter((s) => s.at >= 12).map((s) => ({ ...s, at: round(s.at), offset: round(s.offset), length: round(s.length) }))).toEqual([
      { clip: 0, at: 12, offset: 4, length: 2 - LOOP_EDGE },
      { clip: 0, at: 14 - LOOP_EDGE, offset: 6 - LOOP_EDGE, length: LOOP_EDGE, gainFrom: 1, gainTo: 0 },
      { clip: 0, at: 14, offset: 4, length: LOOP_EDGE, gainFrom: 0, gainTo: 1 },
      { clip: 0, at: 14 + LOOP_EDGE, offset: 4 + LOOP_EDGE, length: 2 - 2 * LOOP_EDGE },
      { clip: 0, at: 16 - LOOP_EDGE, offset: 6 - LOOP_EDGE, length: LOOP_EDGE, gainFrom: 1, gainTo: 0 },
    ]);
    expect(out.filter((s) => s.at < 11).every((s) => s.gainFrom !== undefined)).toBe(true);
  });
});


describe('fadeInAt', () => {
  it('leaves out what is over and keeps what starts later as it is', () => {
    const later = { clip: 1, at: 20, offset: 0, length: 5 };
    expect(fadeInAt([{ clip: 0, at: 0, offset: 0, length: 5 }, later], 10)).toEqual([later]);
  });

  it('starts a segment the seek lands in from silence, then plays the rest straight', () => {
    const out = fadeInAt([{ clip: 0, at: 4, offset: 1, length: 10 }], 6);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ clip: 0, at: 6, offset: 3, gainFrom: 0, gainTo: 1 });
    expect(out[0].length).toBeCloseTo(SEEK_FADE);
    expect(out[1]).toMatchObject({ clip: 0, offset: 3 + SEEK_FADE });
    expect(out[1].at).toBeCloseTo(6 + SEEK_FADE);
    expect(out[1].length).toBeCloseTo(8 - SEEK_FADE);
    expect(out[1].gainFrom).toBeUndefined();
  });

  it('rises to the level a fading segment has there, and goes on fading after', () => {
    const [rise, rest] = fadeInAt([{ clip: 0, at: 0, offset: 0, length: 1, gainFrom: 1, gainTo: 0 }], 0.5, 0.1);
    expect(rise).toMatchObject({ at: 0.5, gainFrom: 0 });
    expect(rise.gainTo).toBeCloseTo(0.4);
    expect(rest.gainFrom).toBeCloseTo(0.4);
    expect(rest.gainTo).toBe(0);
  });

  it('is only the rise when the seek lands in the last moment of a segment', () => {
    const out = fadeInAt([{ clip: 0, at: 0, offset: 0, length: 1 }], 0.995);
    expect(out).toHaveLength(1);
    expect(out[0].length).toBeCloseTo(0.005);
  });
});

describe('nextPassStart', () => {
  const loop = { start: 10, end: 12 };
  it('is the loop start before the loop begins', () => {
    expect(nextPassStart(4, loop)).toBe(10);
    expect(nextPassStart(10, loop)).toBe(10);
  });
  it('is the start of the next pass on the unrolled run, or this one exactly on it', () => {
    expect(nextPassStart(10.5, loop)).toBe(12);
    expect(nextPassStart(12, loop)).toBe(12);
    expect(nextPassStart(13.9, loop)).toBe(14);
  });
  it('is the loop start for a loop with no length', () => {
    expect(nextPassStart(20, { start: 5, end: 5 })).toBe(5);
  });
});

describe('mixLoop', () => {
  it('goes round from the start to where the last clip ends', () => {
    const s = newSong('T', NOW);
    const clip = (start: number, length: number): Clip => ({ id: `c${start}`, takeId: 't', start, offset: 0, length });
    const song = { ...s, tracks: [{ ...newTrackFor(s), clips: [clip(2, 3)] }, { ...newTrackFor(s), id: 'b', clips: [clip(0, 9.5)] }] };
    expect(mixLoop(song)).toMatchObject({ start: 0, end: 9.5 });
  });

  it('is nothing while the song has no clips', () => {
    expect(mixLoop(newSong('T', NOW))).toBeNull();
  });
});

function newTrackFor(song: ReturnType<typeof newSong>) {
  return { ...newTrack('Track', NOW), id: 'a' + song.tracks.length };
}

describe('passClip', () => {
  it('fades a pass put on the track in and out, since it starts and stops where the loop wraps', () => {
    expect(passClip({ start: 10, offset: 2, length: 8 })).toEqual({ start: 10, offset: 2, length: 8, fadeIn: PASS_FADE, fadeOut: PASS_FADE });
  });
});
