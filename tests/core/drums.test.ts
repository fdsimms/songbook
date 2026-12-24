import { describe, expect, it } from 'vitest';
import {
  MAX_DRUM_SECONDS,
  MOST_ROLL,
  bassHz,
  bassNoteName,
  bassOf,
  bassRow,
  bassVoice,
  bassSoundOf,
  editBassSound,
  outOfView,
  PLAIN_BASS,
  type BassSound,
  bassValue,
  drumBass,
  hitValue,
  levelOf,
  renderBass,
  rollOf,
  rollsOf,
  setBass,
  setRoll,
  OTHER_BARS,
  RUN_ON_SECONDS,
  STARTER_BEATS,
  STARTER_FILL,
  MAX_BEAT_BARS,
  addBar,
  barsOf,
  beatFor,
  editBar,
  removeBar,
  withBars,
  clearDrums,
  cycleStep,
  drumBars,
  drumHits,
  drumPlan,
  drumPlayhead,
  drumTakeId,
  drumVoices,
  drumsPlaced,
  drumsRunOn,
  drumsRefusal,
  editBeat,
  newDrumTrack,
  MOST_STEPS,
  parseDrums,
  placeDrums,
  playingStep,
  renderDrums,
  rowOf,
  starterOf,
  stepsOfBar,
  stepGroups,
  untilNextStep,
  stepsPerBar,
  withFill,
  velocityOf,
  withVelocity,
  setVelocity,
  hitLoudness,
  DRUM_TAIL,
  CRASH_SECONDS,
  withoutUnusedMade,
} from '../../src/core/drums';
import { addTake, addTrack, editSong, newSong, newTrack, parseSong, removeTrack, serializeSong } from '../../src/core/song';
import { ownTakes } from '../../src/core/cover';
import type { DrumBeat, Drums, Song, Take, Track, TrackPlugin } from '../../src/core/types';
import { INSTRUMENT_TAIL } from '../../src/core/instruments';

const NOW = new Date(2026, 11, 12, 12);
// 120 bpm in 4/4: a bar is two seconds, a 16th an eighth of a second.
const BAR = 2;

function song(): Song {
  return editSong(newSong('Beat', NOW), { bpm: 120, beatsPerBar: 4 }, NOW);
}

function withDrums(s: Song): { s: Song; track: Track } {
  const track = newDrumTrack(s, NOW);
  return { s: addTrack(s, track, NOW), track };
}

function take(id: string, duration: number): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

function withRecording(s: Song, length: number): Song {
  const t = take('guitar', length);
  const track = newTrack('Guitar', NOW);
  track.clips = [{ id: 'c1', takeId: t.id, start: 0, offset: 0, length }];
  return addTrack(addTake(s, t, NOW), track, NOW);
}

describe('stepGroups', () => {
  it('is a group a beat in 4/4 and 3/4', () => {
    expect(stepGroups({ beatsPerBar: 4 })).toEqual([4, 4, 4, 4]);
    expect(stepGroups({ beatsPerBar: 3 })).toEqual([4, 4, 4]);
  });
  it('follows the song groups in eighths', () => {
    expect(stepGroups({ beatsPerBar: 6 })).toEqual([6, 6]);
    expect(stepGroups({ beatsPerBar: 7, beatUnit: 8 })).toEqual([4, 4, 6]);
    expect(stepGroups({ beatsPerBar: 7, beatUnit: 8, grouping: [3, 2, 2] })).toEqual([6, 4, 4]);
  });
  it('adds up to the steps in a bar', () => {
    for (const song of [{ beatsPerBar: 5, beatUnit: 4 }, { beatsPerBar: 12, beatUnit: 8 }, { beatsPerBar: 5, beatUnit: 16 }, { beatsPerBar: 2, beatUnit: 2 }]) {
      expect(stepGroups(song).reduce((a, b) => a + b, 0)).toBe(stepsPerBar(song));
    }
  });
});

describe('steps', () => {
  it('has a step for each sixteenth note in a bar', () => {
    expect(stepsPerBar({ beatsPerBar: 4 })).toBe(16);
    expect(stepsPerBar({ beatsPerBar: 3 })).toBe(12);
    // A song from before the bottom number was 6/8 at 6 beats: twelve sixteenths, not twenty-four.
    expect(stepsPerBar({ beatsPerBar: 6 })).toBe(12);
    expect(stepsPerBar({ beatsPerBar: 7, beatUnit: 8 })).toBe(14);
    expect(stepsPerBar({ beatsPerBar: 2, beatUnit: 2 })).toBe(16);
    expect(stepsPerBar({ beatsPerBar: 5, beatUnit: 16 })).toBe(5);
  });

  it('cycles a step through a loud hit, a plain one and off', () => {
    let steps = cycleStep({}, 'snare', 4, 16);
    expect(rowOf(steps, 'snare', 16)[4]).toBe(2);
    steps = cycleStep(steps, 'snare', 4, 16);
    expect(rowOf(steps, 'snare', 16)[4]).toBe(1);
    steps = cycleStep(steps, 'snare', 4, 16);
    // A row with no hits left isn't kept.
    expect(steps.snare).toBeUndefined();
  });

  it('cuts a 4/4 beat to a 3/4 bar and pads it back', () => {
    const rock = STARTER_BEATS[0].steps;
    expect(rowOf(rock, 'kick', 12)).toHaveLength(12);
    expect(rowOf({ kick: [2, 0] }, 'kick', 4)).toEqual([2, 0, 0, 0]);
  });

  it('knows a starter beat until it is changed', () => {
    const pop = STARTER_BEATS[1].steps;
    expect(starterOf(pop, 16)).toBe('Pop');
    expect(starterOf(cycleStep(pop, 'tom', 0, 16), 16)).toBeNull();
  });
});

describe('drumBars', () => {
  it('runs to the end of the last recording, in whole bars', () => {
    const s = withRecording(song(), 7.5);
    const bars = drumBars(s);
    expect(bars).toHaveLength(4);
    expect(bars.map((b) => b.start)).toEqual([0, 2, 4, 6]);
  });

  it('gives an empty song eight bars, and a Drums track does not make itself longer', () => {
    const { s } = withDrums(song());
    expect(drumBars(s)).toHaveLength(8);
  });

  it('plays the section a bar starts in, and marks the last bar of each stretch', () => {
    let s = withRecording(song(), 6 * BAR);
    s = { ...s, sections: [{ id: 'v', name: 'Verse', start: 2 * BAR, end: 4 * BAR }] };
    const bars = drumBars(s);
    expect(bars.map((b) => b.beat)).toEqual([OTHER_BARS, OTHER_BARS, 'v', 'v', OTHER_BARS, OTHER_BARS]);
    expect(bars.map((b) => b.last)).toEqual([false, true, false, true, false, true]);
  });

  it('starts on bar 1, leaving a pickup before it without drums', () => {
    // Bar 1 a beat after the start: four bars of 2 s from there cover a recording to 7.5 s.
    const s = withRecording(editSong(song(), { barOne: BAR / 4 }, NOW), 7.5);
    expect(drumBars(s).map((b) => b.start)).toEqual([0.5, 2.5, 4.5, 6.5]);
  });

  it('is nothing without a tempo', () => {
    expect(drumBars(editSong(song(), { bpm: null }, NOW))).toEqual([]);
  });
});

describe('drumsRefusal', () => {
  it('needs a tempo', () => {
    expect(drumsRefusal(editSong(song(), { bpm: null }, NOW))).toBe('Drums need a tempo.');
    expect(drumsRefusal(song())).toBeNull();
  });

  it('refuses a song longer than ten minutes', () => {
    expect(drumsRefusal(withRecording(song(), MAX_DRUM_SECONDS + 5))).toMatch(/up to 10 minutes/);
  });
});

describe('drumHits', () => {
  it("plays a section's own beat, its fill in its last bar, and the other bars' beat elsewhere", () => {
    let { s, track } = withDrums(withRecording(song(), 3 * BAR));
    s = { ...s, sections: [{ id: 'v', name: 'Verse', start: 0, end: 2 * BAR }] };
    s = editBeat(s, track.id, 'v', () => ({ steps: { kick: [2] }, swing: 0, fill: { tom: [1] } }), NOW);
    s = editBeat(s, track.id, OTHER_BARS, () => ({ steps: { clap: [0, 0, 0, 0, 1] }, swing: 0 }), NOW);
    const hits = drumHits(s, s.tracks.find((t) => t.id === track.id)!.drums!);
    expect(hits).toEqual([
      { at: 0, sound: 'kick', level: 2 },
      { at: BAR, sound: 'tom', level: 1 },
      { at: 2 * BAR + 0.5, sound: 'clap', level: 1 },
    ]);
  });

  it('plays every second 16th late by the swing', () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    s = editBeat(s, track.id, OTHER_BARS, () => ({ steps: { hat: [1, 1] }, swing: 0.2 }), NOW);
    const hits = drumHits(s, s.tracks.find((t) => t.id === track.id)!.drums!);
    expect(hits.map((h) => h.at)).toEqual([0, 0.125 + 0.2 * 0.125]);
  });

  it('lets a section without a beat of its own play the other bars', () => {
    const { track } = withDrums(song());
    expect(beatFor(track.drums!, 'chorus')).toBe(track.drums!.beats[OTHER_BARS]);
  });
});

describe('drumPlayhead', () => {
  function sectioned() {
    let { s, track } = withDrums(withRecording(song(), 4 * BAR));
    s = { ...s, sections: [{ id: 'v', name: 'Verse', start: BAR, end: 3 * BAR }] };
    s = editBeat(s, track.id, 'v', (b) => ({ ...b, fill: { tom: [1] } }), NOW);
    return { s, drums: s.tracks.find((t) => t.id === track.id)!.drums! };
  }

  it('names the bar, whatever beat it plays, and how far across it the song is', () => {
    const { s, drums } = sectioned();
    expect(drumPlayhead(s, drums, 0)).toEqual({ bar: 0, fraction: 0, key: OTHER_BARS, fill: false, inStretch: 0, stretchBars: 1 });
    expect(drumPlayhead(s, drums, BAR + 0.5)).toEqual({ bar: 1, fraction: 0.25, key: 'v', fill: false, inStretch: 0, stretchBars: 2 });
    expect(drumPlayhead(s, drums, 3 * BAR - 0.01)).toMatchObject({ bar: 2, key: 'v', fill: true, inStretch: 1, stretchBars: 2 });
    expect(drumPlayhead(s, drums, 3 * BAR + 0.1)).toMatchObject({ bar: 3, key: OTHER_BARS, inStretch: 0 });
  });

  it('is null outside the song', () => {
    const { s, drums } = sectioned();
    expect(drumPlayhead(s, drums, -1)).toBeNull();
    expect(drumPlayhead(s, drums, 99 * BAR)).toBeNull();
  });

  it("gives each bar what it plays: the beat's bars in turn, and the fill in the stretch's last bar", () => {
    const { s, drums } = sectioned();
    const bars = drumBars(s);
    expect(stepsOfBar(drums, bars[0])).toBe(drums.beats[OTHER_BARS].steps);
    expect(stepsOfBar(drums, bars[1])).toBe(drums.beats.v.steps);
    expect(stepsOfBar(drums, bars[2])).toBe(drums.beats.v.fill);
  });
});

describe('playingStep', () => {
  function sectioned() {
    let { s, track } = withDrums(withRecording(song(), 3 * BAR));
    s = { ...s, sections: [{ id: 'v', name: 'Verse', start: 0, end: 2 * BAR }] };
    s = editBeat(s, track.id, 'v', (b) => ({ ...b, fill: { tom: [1] } }), NOW);
    return { s, drums: s.tracks.find((t) => t.id === track.id)!.drums! };
  }

  it('names the step the playhead is on, in a bar of that beat', () => {
    const { s, drums } = sectioned();
    expect(playingStep(s, drums, 'v', 0)).toEqual({ step: 0, bar: 0, fill: false });
    expect(playingStep(s, drums, 'v', 0.3)).toEqual({ step: 2, bar: 0, fill: false });
    expect(playingStep(s, drums, 'v', BAR - 0.01)).toEqual({ step: 15, bar: 0, fill: false });
    expect(playingStep(s, drums, 'v', 2 * BAR - 0.01)).toEqual({ step: 15, bar: 0, fill: true });
  });

  it("is null in another beat's bars and outside the song", () => {
    const { s, drums } = sectioned();
    expect(playingStep(s, drums, 'v', 2 * BAR + 0.1)).toBeNull();
    expect(playingStep(s, drums, OTHER_BARS, 0.1)).toBeNull();
    expect(playingStep(s, drums, OTHER_BARS, 2 * BAR + 0.1)).toEqual({ step: 0, bar: 0, fill: false });
    expect(playingStep(s, drums, 'v', 99 * BAR)).toBeNull();
    expect(playingStep(s, drums, 'v', -1)).toBeNull();
  });

  it('waits for a swung step to start late', () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, swing: 0.4 }), NOW);
    const drums = s.tracks.find((t) => t.id === track.id)!.drums!;
    // The second step is due at 0.125 s, swung to 0.175 s.
    expect(playingStep(s, drums, OTHER_BARS, 0.15)).toEqual({ step: 0, bar: 0, fill: false });
    expect(playingStep(s, drums, OTHER_BARS, 0.18)).toEqual({ step: 1, bar: 0, fill: false });
  });
});

describe('a beat of several bars', () => {
  const one = { kick: [2] };
  const two = { snare: [0, 0, 0, 0, 2] };
  const three = { hat: [1] };

  it('keeps its first bar where an older Tinpan reads it, and the rest after', () => {
    const beat = withBars({ steps: {}, swing: 0.1, fill: { tom: [1] } }, [one, two]);
    expect(beat).toEqual({ steps: one, moreBars: [two], swing: 0.1, fill: { tom: [1] } });
    expect(barsOf(beat)).toEqual([one, two]);
    expect(withBars(beat, [three])).toEqual({ steps: three, swing: 0.1, fill: { tom: [1] } });
    expect(barsOf(withBars(beat, Array(12).fill(one)))).toHaveLength(MAX_BEAT_BARS);
  });

  it('adds a bar as a copy, edits one bar, and removes any but the last one left', () => {
    let beat = addBar({ steps: one, swing: 0 }, 0);
    expect(barsOf(beat)).toEqual([one, one]);
    beat = editBar(beat, 1, () => two);
    expect(barsOf(beat)).toEqual([one, two]);
    expect(barsOf(addBar(beat, 1))).toEqual([one, two, two]);
    expect(barsOf(removeBar(beat, 0))).toEqual([two]);
    expect(removeBar({ steps: one, swing: 0 }, 0)).toEqual({ steps: one, swing: 0 });
    expect(editBar(beat, 5, () => three)).toBe(beat);
    let full: DrumBeat = { steps: one, swing: 0 };
    for (let i = 0; i < 20; i++) full = addBar(full, 0);
    expect(barsOf(full)).toHaveLength(MAX_BEAT_BARS);
  });

  it("plays its bars in turn through each stretch, starting over in the next one, with the fill last", () => {
    let { s, track } = withDrums(withRecording(song(), 7 * BAR));
    s = { ...s, sections: [{ id: 'v', name: 'Verse', start: 0, end: 3 * BAR }, { id: 'v2', name: 'Verse', start: 5 * BAR, end: 7 * BAR }] };
    s = editBeat(s, track.id, 'v', () => withBars({ steps: {}, swing: 0 }, [one, two]), NOW);
    s = editBeat(s, track.id, 'v2', () => withBars({ steps: {}, swing: 0, fill: three }, [one, two]), NOW);
    s = editBeat(s, track.id, OTHER_BARS, () => withBars({ steps: {}, swing: 0 }, [three, one]), NOW);
    expect(drumBars(s).map((b) => b.index)).toEqual([0, 1, 2, 0, 1, 0, 1]);
    const hits = drumHits(s, s.tracks.find((t) => t.id === track.id)!.drums!);
    expect(hits.map((h) => `${h.at}:${h.sound}`)).toEqual([
      '0:kick', // verse bar 1
      `${BAR + 0.5}:snare`, // verse bar 2
      `${2 * BAR}:kick`, // verse bar 3 starts over
      `${3 * BAR}:hat`, // the other bars, their own first bar
      `${4 * BAR}:kick`,
      `${5 * BAR}:kick`, // the second verse starts at its first bar
      `${6 * BAR}:hat`, // and its last bar is the fill
    ]);
    const drums = s.tracks.find((t) => t.id === track.id)!.drums!;
    expect(playingStep(s, drums, 'v', BAR + 0.01)).toEqual({ step: 0, bar: 1, fill: false });
    expect(playingStep(s, drums, 'v', 2 * BAR + 0.01)).toEqual({ step: 0, bar: 0, fill: false });
  });

  it('reads its bars back, and cleans up damaged ones', () => {
    let { s, track } = withDrums(song());
    s = editBeat(s, track.id, OTHER_BARS, (b) => addBar(b, 0), NOW);
    expect(parseSong(serializeSong(s))).toEqual(s);
    expect(parseDrums({ beats: { other: { steps: { kick: [1] }, moreBars: [{ hat: [2] }, 'x'], swing: 0 } } })).toEqual({
      beats: { other: { steps: { kick: [1] }, moreBars: [{ hat: [2] }, {}], swing: 0 } },
    });
  });
});

describe('untilNextStep', () => {
  it('counts to the next 16th, and none when on one', () => {
    expect(untilNextStep(song(), 0)).toBe(0);
    expect(untilNextStep(song(), 0.125)).toBe(0);
    expect(untilNextStep(song(), 0.13)).toBeCloseTo(0.12, 9);
    expect(untilNextStep(song(), BAR - 0.01)).toBeCloseTo(0.01, 9);
  });
});

describe('drumPlan and the key', () => {
  it('names the same drums the same, and changes with the beat, the tempo or the length', () => {
    const { s, track } = withDrums(withRecording(song(), 4 * BAR));
    const plan = drumPlan(s, track)!;
    // The song's four bars and a second to ring out, then the run-on and its own second.
    expect(plan.played).toBe(4 * BAR + 1);
    expect(plan.seconds).toBe(4 * BAR + 1 + RUN_ON_SECONDS + 1);
    expect(drumPlan(s, track)!.key).toBe(plan.key);
    const louder = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, steps: cycleStep(b.steps, 'tom', 0, 16) }), NOW);
    expect(drumPlan(louder, louder.tracks.find((t) => t.id === track.id)!)!.key).not.toBe(plan.key);
    expect(drumPlan(editSong(s, { bpm: 100 }, NOW), track)!.key).not.toBe(plan.key);
    expect(drumPlan(withRecording(s, 9 * BAR), track)!.key).not.toBe(plan.key);
  });

  it('has no plan for a track of recordings or a song without a tempo', () => {
    const { s, track } = withDrums(song());
    expect(drumPlan(s, newTrack('Vocal', NOW))).toBeNull();
    expect(drumPlan(editSong(s, { bpm: null }, NOW), track)).toBeNull();
  });
});

describe('placing the drums', () => {
  it('puts the take on the track as its one clip, and drops the drums it replaces', () => {
    let { s, track } = withDrums(song());
    const first = drumPlan(s, track)!;
    s = placeDrums(s, track.id, first, `drums/${first.key}.m4a`, NOW);
    let placed = s.tracks.find((t) => t.id === track.id)!;
    expect(drumsPlaced(s, placed, first)).toBe(true);
    expect(placed.clips).toEqual([{ id: `${drumTakeId(first.key)}-clip`, takeId: drumTakeId(first.key), start: 0, offset: 0, length: first.played }]);

    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, swing: 0.3 }), NOW);
    placed = s.tracks.find((t) => t.id === track.id)!;
    const second = drumPlan(s, placed)!;
    expect(drumsPlaced(s, placed, second)).toBe(false);
    s = placeDrums(s, track.id, second, `drums/${second.key}.m4a`, NOW);
    expect(s.takes.map((t) => t.id)).toEqual([drumTakeId(second.key)]);
  });

  it("keeps the drums out of the person's takes, and takes them away with their track", () => {
    let { s, track } = withDrums(song());
    const plan = drumPlan(s, track)!;
    s = placeDrums(s, track.id, plan, 'drums/x.m4a', NOW);
    expect(s.takes).toHaveLength(1);
    expect(ownTakes(s)).toEqual([]);
    expect(removeTrack(s, track.id, NOW).takes).toEqual([]);
  });

  it('takes the drums off a track whose drums can no longer be made, keeping its beats', () => {
    let { s, track } = withDrums(song());
    const plan = drumPlan(s, track)!;
    s = placeDrums(s, track.id, plan, 'drums/x.m4a', NOW);
    const cleared = clearDrums(editSong(s, { bpm: null }, NOW), track.id, NOW);
    expect(cleared.tracks.find((t) => t.id === track.id)).toMatchObject({ clips: [], drums: track.drums });
    expect(cleared.takes).toEqual([]);
  });

  it('leaves a song with no unused drums as it is', () => {
    const s = song();
    expect(withoutUnusedMade(s)).toBe(s);
  });
});

describe('the run-on', () => {
  it("plays the other bars' beat, with no fill, after the song's ring-out", () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    s = editBeat(s, track.id, OTHER_BARS, () => ({ steps: { kick: [2] }, swing: 0, fill: { tom: [1] } }), NOW);
    const plan = drumPlan(s, s.tracks.find((t) => t.id === track.id)!)!;
    // The song's one bar is its last, so it plays the fill; the run-on plays the beat, a bar at a time, from the ring-out's end.
    expect(plan.hits[0]).toEqual({ at: 0, sound: 'tom', level: 1 });
    expect(plan.hits.slice(1, 3)).toEqual([
      { at: BAR + 1, sound: 'kick', level: 2 },
      { at: 2 * BAR + 1, sound: 'kick', level: 2 },
    ]);
    expect(plan.hits.filter((h) => h.at >= BAR + 1)).toHaveLength(RUN_ON_SECONDS / BAR);
  });

  it('stops short of the longest drums there can be', () => {
    const { s, track } = withDrums(withRecording(song(), MAX_DRUM_SECONDS - BAR));
    const plan = drumPlan(s, track)!;
    expect(plan.seconds).toBe(MAX_DRUM_SECONDS + 2);
  });

  it('carries the drums on past the end while a layer records, joined at the bar line', () => {
    let { s, track } = withDrums(withRecording(song(), 2 * BAR));
    const plan = drumPlan(s, track)!;
    s = placeDrums(s, track.id, plan, 'drums/x.m4a', NOW);
    const clipId = `${drumTakeId(plan.key)}-clip`;
    const running = drumsRunOn(s).tracks.find((t) => t.id === track.id)!;
    expect(running.clips).toEqual([
      { id: clipId, takeId: drumTakeId(plan.key), start: 0, offset: 0, length: 2 * BAR, fadeOut: 0.02 },
      { id: `${clipId}-on`, takeId: drumTakeId(plan.key), start: 2 * BAR, offset: 2 * BAR + 1, length: RUN_ON_SECONDS + 1, fadeIn: 0.02 },
    ]);
    // The song itself is untouched, and a song with no drums comes back as it is.
    expect(s.tracks.find((t) => t.id === track.id)!.clips).toHaveLength(1);
    const plain = song();
    expect(drumsRunOn(plain)).toBe(plain);
  });
});

describe('editing a beat', () => {
  it("gives a section its own beat, starting from the one it played", () => {
    let { s, track } = withDrums(song());
    s = editBeat(s, track.id, 'chorus', (b) => ({ ...b, steps: cycleStep(b.steps, 'clap', 4, 16) }), NOW);
    const drums = s.tracks.find((t) => t.id === track.id)!.drums!;
    expect(rowOf(drums.beats.chorus.steps, 'clap', 16)[4]).toBe(2);
    expect(rowOf(drums.beats.chorus.steps, 'kick', 16)).toEqual(rowOf(drums.beats[OTHER_BARS].steps, 'kick', 16));
  });

  it('turns a fill on from the starter fill, and off again', () => {
    const beat = STARTER_BEATS[0];
    expect(withFill({ steps: beat.steps, swing: 0 }, true).fill).toBe(STARTER_FILL);
    expect(withFill({ steps: beat.steps, swing: 0, fill: {} }, false)).toEqual({ steps: beat.steps, swing: 0 });
  });

  it('keeps swing in range', () => {
    let { s, track } = withDrums(song());
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, swing: 3 }), NOW);
    expect(s.tracks.find((t) => t.id === track.id)!.drums!.beats[OTHER_BARS].swing).toBe(0.4);
  });
});

describe('reading and writing', () => {
  it('reads back what it wrote', () => {
    let { s, track } = withDrums(song());
    s = editBeat(s, track.id, 'v', (b) => withFill(b, true), NOW);
    const plan = drumPlan(s, s.tracks.find((t) => t.id === track.id)!)!;
    s = placeDrums(s, track.id, plan, 'drums/x.m4a', NOW);
    expect(parseSong(serializeSong(s))).toEqual(s);
  });

  it('keeps every step of the longest bar there can be (16/2) when read back', () => {
    expect(stepsPerBar({ beatsPerBar: 16, beatUnit: 2 })).toBe(MOST_STEPS);
    const kick = Array.from({ length: MOST_STEPS }, (_, i) => (i % 3 === 0 ? 2 : 0));
    const bass = Array.from({ length: MOST_STEPS }, () => 0);
    const parsed = parseDrums({ beats: { other: { steps: { kick, bass }, swing: 0 } } })!;
    expect(parsed.beats.other.steps.kick).toEqual(kick);
    expect(parsed.beats.other.steps.bass).toHaveLength(MOST_STEPS);
  });

  it('cleans up a damaged beat', () => {
    expect(parseDrums({ beats: { other: { steps: { kick: [2, 7, 'x'], bongo: [1] }, swing: 9 } } })).toEqual({ beats: { other: { steps: { kick: [2, 0, 0] }, swing: 0.4 } } });
    expect(parseDrums('nope')).toBeNull();
  });
});

describe('the sound', () => {
  it('makes each sound, none past full scale', () => {
    const voices = drumVoices(8000);
    for (const v of Object.values(voices)) {
      expect(v.length).toBeGreaterThan(0);
      expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(0.9 + 1e-6);
    }
  });

  it('lets each sound die away to nothing, so a hit never ends in a tick', () => {
    for (const rate of [8000, 44100]) {
      for (const [sound, v] of Object.entries(drumVoices(rate))) {
        const peak = v.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
        expect(Math.abs(v[v.length - 1]), sound).toBe(0);
        // The last millisecond is far below the hit, and no step in the tail is a jump.
        const last = v.slice(v.length - Math.round(rate * 0.001));
        expect(Math.max(...last.map(Math.abs)), sound).toBeLessThan(peak * 0.01);
      }
    }
  });

  it('puts each hit where it falls, the same every time', () => {
    const run = () => {
      const work = renderDrums([{ at: 0.5, sound: 'kick', level: 2 }], [], PLAIN_BASS, 1, 8000);
      let step = work.next();
      while (!step.done) step = work.next();
      expect(step.value).toHaveLength(1);
      return step.value[0];
    };
    const out = run();
    expect(out).toHaveLength(8000);
    expect(Math.max(...out.slice(0, 3999).map(Math.abs))).toBe(0);
    expect(Math.max(...out.slice(4000).map(Math.abs))).toBeGreaterThan(0.5);
    expect(run()).toEqual(out);
  });

  it('fades out a hit still sounding where the file ends', () => {
    const rate = 8000;
    const work = renderDrums([{ at: 0.8, sound: 'kick', level: 2 }], [], PLAIN_BASS, 1, rate);
    let step = work.next();
    while (!step.done) step = work.next();
    const out = step.value[0];
    // The kick is half a second long, so it's well up when the file runs out 0.2 seconds in.
    expect(Math.max(...out.slice(rate * 0.95, rate * 0.99).map(Math.abs))).toBeGreaterThan(0.05);
    expect(Math.abs(out[out.length - 1])).toBe(0);
    for (let i = out.length - 8; i < out.length; i++) expect(Math.abs(out[i])).toBeLessThan(0.02);
  });

  it('cuts an open hat short at the next hat, and never goes past full scale', () => {
    const work = renderDrums(
      [
        { at: 0, sound: 'openHat', level: 2 },
        { at: 0.1, sound: 'kick', level: 2 },
        { at: 0.1, sound: 'snare', level: 2 },
        { at: 0.1, sound: 'clap', level: 2 },
        { at: 0.1, sound: 'tom', level: 2 },
        { at: 0.25, sound: 'hat', level: 1 },
      ],
      [],
      PLAIN_BASS,
      1,
      8000,
    );
    let step = work.next();
    while (!step.done) step = work.next();
    expect(Math.max(...step.value[0].map(Math.abs))).toBeLessThanOrEqual(1);
  });
});

describe('rolls', () => {
  it('keeps the level and the number of hits in one value', () => {
    expect(hitValue(1, 1)).toBe(1);
    expect(hitValue(2, 3)).toBe(22);
    expect(levelOf(22)).toBe(2);
    expect(rollOf(22)).toBe(3);
    expect(rollOf(2)).toBe(1);
    expect(rollOf(hitValue(1, 99))).toBe(MOST_ROLL);
  });
  it('reads a value that is not one as no hit', () => {
    expect(levelOf(5)).toBe(0);
    expect(levelOf(40)).toBe(0);
    expect(levelOf(-1)).toBe(0);
    expect(rollOf(0)).toBe(1);
  });
  it('shows a rolled step as its level, so the rest of the app reads it as before', () => {
    const steps = { hat: [1, 12, 0, 31] };
    expect(rowOf(steps, 'hat', 4)).toEqual([1, 2, 0, 1]);
    expect(rollsOf(steps, 'hat', 4)).toEqual([1, 2, 1, 4]);
  });
  it('sets a roll on a hit, and not on a step with none', () => {
    const steps = setRoll({ hat: [1, 2, 0] }, 'hat', 1, 3, 3);
    expect(steps.hat).toEqual([1, 22, 0]);
    expect(setRoll(steps, 'hat', 2, 3, 3)).toBe(steps);
    expect(setRoll(steps, 'hat', 1, 1, 3).hat).toEqual([1, 2, 0]);
  });
  it('keeps the roll while a tap changes the level, and loses it when the hit goes', () => {
    let steps = setRoll({ hat: [2] }, 'hat', 0, 3, 16);
    steps = cycleStep(steps, 'hat', 0, 16);
    expect(rowOf(steps, 'hat', 16)[0]).toBe(1);
    expect(rollsOf(steps, 'hat', 16)[0]).toBe(3);
    steps = cycleStep(steps, 'hat', 0, 16);
    expect(steps.hat).toBeUndefined();
    steps = cycleStep(steps, 'hat', 0, 16);
    expect(rollsOf(steps, 'hat', 16)[0]).toBe(1);
  });
  it('plays a roll as evenly spaced hits in its step, building up', () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, steps: { hat: [hitValue(2, 4)] } }), NOW);
    const hits = drumHits(s, s.tracks.find((t) => t.id === track.id)!.drums!);
    expect(hits.map((h) => Math.round(h.at * 1000))).toEqual([0, 31, 63, 94]);
    expect(hits.map((h) => h.level)).toEqual([2, 2, 2, 2]);
    expect(hits[0].gain!).toBeLessThan(hits[3].gain!);
    expect(hits[3].gain).toBe(1);
  });
  it('plays a plain hit as it did, with no gain', () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, steps: { kick: [1] } }), NOW);
    expect(drumHits(s, s.tracks.find((t) => t.id === track.id)!.drums!)).toEqual([{ at: 0, sound: 'kick', level: 1 }]);
  });
  it('is kept through a song file', () => {
    const drums = parseDrums({ beats: { other: { steps: { hat: [12, 31, 7, 1] }, swing: 0 } } })!;
    expect(drums.beats.other.steps.hat).toEqual([12, 31, 0, 1]);
  });
});

describe('the 808', () => {
  it('keeps a note and its slide in one value', () => {
    expect(bassOf(0)).toBeNull();
    expect(bassOf(bassValue(0, false))).toEqual({ note: 0, slide: false });
    expect(bassOf(bassValue(-5, true))).toEqual({ note: -5, slide: true });
    expect(bassOf(bassValue(7, false))).toEqual({ note: 7, slide: false });
    expect(bassOf(bassValue(19, true))).toEqual({ note: 19, slide: true });
    expect(bassOf(bassValue(40, false))?.note).toBe(19);
    expect(bassOf(99)).toBeNull();
  });
  it('sets and takes off a note, and keeps the row in a bar', () => {
    let steps = setBass({}, 3, { note: 2, slide: true }, 16);
    expect(bassOf(bassRow(steps, 16)[3])).toEqual({ note: 2, slide: true });
    expect(setBass(steps, 99, { note: 0, slide: false }, 16)).toBe(steps);
    steps = setBass(steps, 3, null, 16);
    expect(steps.bass).toBeUndefined();
  });
  it('is kept through a song file, and a value that is not a note is dropped', () => {
    const drums = parseDrums({ beats: { other: { steps: { bass: [bassValue(0, false), 0, 77, bassValue(3, true)] }, swing: 0 } } })!;
    expect(drums.beats.other.steps.bass).toEqual([bassValue(0, false), 0, 0, bassValue(3, true)]);
  });
  it('is pitched from the song key, F where there is none', () => {
    expect(bassHz('', 0)).toBeCloseTo(43.65, 1);
    expect(bassHz('F', 0)).toBeCloseTo(43.65, 1);
    expect(bassHz('G', 0)).toBeCloseTo(49, 0);
    expect(bassHz('Am', 12 - 12)).toBeCloseTo(55, 0);
    expect(bassHz('F', 12)).toBeCloseTo(bassHz('F', 0) * 2, 5);
  });
  it('names a note from the key', () => {
    expect(bassNoteName('', 0)).toBe('F');
    expect(bassNoteName('G', 0)).toBe('G');
    expect(bassNoteName('Am', 3)).toBe('C');
    expect(bassNoteName('F', -5)).toBe('C');
  });
  it('places its notes on the steps, a swung one late', () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, swing: 0.4, steps: { bass: [bassValue(0, false), bassValue(3, true)] } }), NOW);
    const notes = drumBass(s, s.tracks.find((t) => t.id === track.id)!.drums!, 'F');
    expect(notes.map((n) => Math.round(n.at * 1000))).toEqual([0, 175]);
    expect(notes[1].slide).toBe(true);
    expect(notes[1].hz).toBeCloseTo(bassHz('F', 3), 5);
  });
  it('makes a new file when a note, or the key it is pitched from, changes, and the old names stay for beats without one', () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    const plain = drumPlan(s, s.tracks.find((t) => t.id === track.id)!)!;
    expect(plain.bass).toEqual([]);
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, steps: { ...b.steps, bass: [bassValue(0, false)] } }), NOW);
    const withNote = drumPlan(s, s.tracks.find((t) => t.id === track.id)!)!;
    expect(withNote.key).not.toBe(plain.key);
    const inG = drumPlan({ ...s, key: 'G' }, s.tracks.find((t) => t.id === track.id)!)!;
    expect(inG.key).not.toBe(withNote.key);
  });
  it('sounds, and a note that slides carries on where a new note would start over', () => {
    const rate = 8000;
    const length = rate * 2;
    const energy = (out: Float32Array, a: number, b: number) => {
      let sum = 0;
      for (let i = Math.round(a * rate); i < Math.round(b * rate); i++) sum += out[i] * out[i];
      return sum;
    };
    const plain = new Float32Array(length);
    renderBass(plain, [{ at: 0, hz: 43.65, slide: false }, { at: 0.5, hz: 65, slide: false }], PLAIN_BASS, rate);
    const slid = new Float32Array(length);
    renderBass(slid, [{ at: 0, hz: 43.65, slide: true }, { at: 0.5, hz: 65, slide: false }], PLAIN_BASS, rate);
    expect(energy(plain, 0, 0.5)).toBeGreaterThan(0);
    // Once it's there, the note slid to is as loud as one hit fresh (within half a dB).
    expect(Math.abs(10 * Math.log10(energy(slid, 0.65, 0.95) / energy(plain, 0.65, 0.95)))).toBeLessThan(0.5);
    // A new note starts from silence; a slid one doesn't stop.
    expect(energy(slid, 0.495, 0.505)).toBeGreaterThan(energy(plain, 0.495, 0.505));
  });
  it('plays one note on its own as the beat would, higher notes at a higher pitch', () => {
    const rate = 8000;
    const crossings = (v: Float32Array) => {
      let n = 0;
      for (let i = rate * 0.2; i < rate * 0.6; i++) if (v[i - 1] < 0 && v[i] >= 0) n++;
      return n;
    };
    const low = bassVoice('G', 0, 0, rate);
    const high = bassVoice('G', 7, 0, rate);
    expect(low.some((x) => Math.abs(x) > 0.1)).toBe(true);
    expect(crossings(high)).toBeGreaterThan(crossings(low));
  });
  it('reaches the next note sooner on a quick slide than a long one, and never jumps on slides closer together than that', () => {
    const rate = 8000;
    const crossings = (slide: BassSound['slide'], from: number, to: number) => {
      const out = new Float32Array(rate * 2);
      renderBass(out, [{ at: 0, hz: 50, slide: true }, { at: 0.5, hz: 200, slide: false }], { drive: 0, slide }, rate);
      let n = 0;
      for (let i = Math.round(from * rate); i < to * rate; i++) if (out[i - 1] < 0 && out[i] >= 0) n++;
      return n;
    };
    expect(crossings('quick', 0.5, 0.8)).toBeGreaterThan(crossings('medium', 0.5, 0.8));
    expect(crossings('medium', 0.5, 0.8)).toBeGreaterThan(crossings('long', 0.5, 0.8));
    expect(crossings('long', 0.9, 1.4)).toBe(crossings('quick', 0.9, 1.4));
    // Slid on after 0.05 s of a 0.3 s slide up: it turns back from where it had got to, so 200 Hz is never reached.
    const out = new Float32Array(rate * 2);
    renderBass(out, [{ at: 0, hz: 50, slide: true }, { at: 0.5, hz: 200, slide: true }, { at: 0.55, hz: 50, slide: false }], { drive: 0, slide: 'long' }, rate);
    let n = 0;
    for (let i = 0.55 * rate; i < 0.65 * rate; i++) if (out[i - 1] < 0 && out[i] >= 0) n++;
    expect(n).toBeLessThanOrEqual(7);
  });
  it('gains higher tones when driven, at the same loudness and centered on zero', () => {
    const rate = 8000;
    const rms = (v: Float32Array) => 10 * Math.log10(v.reduce((a, x) => a + x * x, 0) / v.length);
    const above = (v: Float32Array) => {
      const a = Math.exp((-2 * Math.PI * 200) / rate);
      let x = v;
      for (let pass = 0; pass < 4; pass++) {
        const y = new Float32Array(x.length);
        for (let i = 1; i < x.length; i++) y[i] = a * (y[i - 1] + x[i] - x[i - 1]);
        x = y;
      }
      return rms(x);
    };
    const [plain, half, full] = [0, 0.5, 1].map((drive) => bassVoice('F#m', 0, drive, rate));
    expect(Math.abs(rms(half) - rms(plain))).toBeLessThan(0.3);
    expect(Math.abs(rms(full) - rms(plain))).toBeLessThan(0.3);
    expect(above(half)).toBeGreaterThan(above(plain) + 10);
    expect(above(full)).toBeGreaterThan(above(half));
    expect(Math.abs(half.reduce((a, x) => a + x, 0) / half.length)).toBeLessThan(0.01);
  });
  it('keeps its sound through a file and a beat edit, only where it differs from plain', () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    const drums = () => s.tracks.find((t) => t.id === track.id)!.drums!;
    expect(bassSoundOf(drums())).toEqual(PLAIN_BASS);
    s = editBassSound(s, track.id, { drive: 0.5, slide: 'long' }, NOW);
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, swing: 0.2 }), NOW);
    expect(bassSoundOf(parseDrums(JSON.parse(JSON.stringify(drums())))!)).toEqual({ drive: 0.5, slide: 'long' });
    s = editBassSound(s, track.id, { drive: 0, slide: 'medium' }, NOW);
    expect(drums()).not.toHaveProperty('bassDrive');
    expect(drums()).not.toHaveProperty('bassSlide');
    expect(parseDrums({ beats: {}, bassDrive: 9, bassSlide: 'slow' })).toEqual({ beats: {}, bassDrive: 1 });
    expect(parseDrums({ beats: {}, bassDrive: 'loud' })).toEqual({ beats: {} });
  });
  it('is made again when its sound changes, and not for a beat with no 808', () => {
    let { s, track } = withDrums(withRecording(song(), BAR));
    const key = (x: Song) => drumPlan(x, x.tracks.find((t) => t.id === track.id)!)!.key;
    expect(key(editBassSound(s, track.id, { drive: 0.5, slide: 'long' }, NOW))).toBe(key(s));
    s = editBeat(s, track.id, OTHER_BARS, (b) => ({ ...b, steps: { bass: [bassValue(0, true), 0, bassValue(12, false)] } }), NOW);
    expect(new Set([key(s), key(editBassSound(s, track.id, { drive: 0.5 }, NOW)), key(editBassSound(s, track.id, { slide: 'quick' }, NOW))]).size).toBe(3);
  });
  it('marks a note in the octave not shown', () => {
    expect([7, 8, -5].map((n) => outOfView(n, 'low'))).toEqual([null, 'above', null]);
    expect([7, 6, 19].map((n) => outOfView(n, 'high'))).toEqual([null, 'below', null]);
  });
  it('is cut off at the end of the file without a click', () => {
    const out = new Float32Array(4000);
    renderBass(out, [{ at: 0.2, hz: 50, slide: false }], PLAIN_BASS, 8000);
    expect(Math.abs(out[out.length - 1])).toBeLessThan(0.01);
  });
});

describe("a hit's own loudness", () => {
  it('is kept with its roll, and one as hard as a plain or louder hit reads as one', () => {
    expect(velocityOf(1)).toBe(88);
    expect(velocityOf(2)).toBe(120);
    expect(velocityOf(0)).toBe(0);
    const soft = withVelocity(hitValue(1, 3), 40);
    expect([velocityOf(soft), rollOf(soft), levelOf(soft)]).toEqual([40, 3, 1]);
    expect(withVelocity(soft, 88)).toBe(hitValue(1, 3));
    expect(withVelocity(1, 120)).toBe(2);
    expect(velocityOf(setRoll({ hat: [soft] }, 'hat', 0, 2, 4).hat![0])).toBe(40);
    // Only a hit has one.
    expect(setVelocity({}, 'kick', 0, 50, 4).kick?.[0] ?? 0).toBe(0);
  });

  it('is cleared by the taps that clear any hit, and read back from a file', () => {
    let steps = setVelocity({ kick: [1, 0, 0, 0] }, 'kick', 0, 50, 4);
    expect(parseDrums({ beats: { other: { steps, swing: 0 } } })!.beats.other.steps.kick![0]).toBe(steps.kick![0]);
    // 50 is nearest a plain hit, which the next tap takes off.
    steps = cycleStep(steps, 'kick', 0, 4);
    expect(steps.kick?.[0] ?? 0).toBe(0);
  });

  it('is how loud it plays, against its row', () => {
    const { s, track } = withDrums(song());
    const played = (drums: Partial<Drums>) => drumPlan(s, { ...track, drums: { beats: { other: { swing: 0, steps: { kick: [withVelocity(1, 30)] } } }, ...drums } })!.hits.filter((h) => h.sound === 'kick');
    expect(hitLoudness(played({})[0])).toBeLessThan(0.3);
    expect(hitLoudness(played({ rows: { kick: { db: -6 } } })[0]) / hitLoudness(played({})[0])).toBeCloseTo(0.501, 2);
    expect(played({ rows: { kick: { muted: true } } })).toEqual([]);
    expect(played({ rows: { hat: { solo: true } } })).toEqual([]);
  });
});

describe('drums made before rows had settings', () => {
  it('keep the name of the file they were made in, so none is made again', () => {
    const s = editSong(newSong('Beat', NOW), { bpm: 121 }, NOW);
    const steps = setRoll({ hat: [1, 2, 1, 2], kick: [1, 0, 0, 0, 2], openHat: [0, 0, 2], tom: [1], clap: [0, 1], snare: [0, 0, 2], bass: [6, 0, 0, 26] }, 'hat', 1, 3, 16);
    const track: Track = { ...newDrumTrack(s, NOW), drums: { bassDrive: 0.4, beats: { other: { swing: 0.2, steps, fill: STARTER_FILL } } } };
    expect(drumPlan(s, track)!.key).toBe('ea2d22a2ba898dbc');
  });
});

describe('a crash', () => {
  it('leaves longer to ring out only when one near the end needs it', () => {
    const { s, track } = withDrums(withRecording(song(), 4 * BAR));
    const plan = (steps: Drums['beats'][string]['steps'], beat: string) => drumPlan({ ...s, sections: [{ id: 'v', name: 'Verse', start: 0, end: BAR }] }, { ...track, drums: { beats: { [OTHER_BARS]: { swing: 0, steps: beat === 'v' ? {} : steps }, v: { swing: 0, steps } } } })!;
    expect(plan({ crash: [1] }, 'v').tail).toBe(DRUM_TAIL);
    expect(plan({ crash: [1] }, OTHER_BARS).tail).toBe(DRUM_TAIL);
    expect(plan({ crash: [0, 0, 0, 0, 0, 0, 0, 0, 1] }, OTHER_BARS).tail).toBe(CRASH_SECONDS);
    expect(plan({ tom: [0, 0, 0, 0, 0, 0, 0, 0, 1] }, OTHER_BARS).tail).toBe(DRUM_TAIL);
    expect(drumVoices(8000).crash).toHaveLength(CRASH_SECONDS * 8000);
  });
});

describe("a Drums track on another app's drums", () => {
  const APP: TrackPlugin = { id: 'app1', type: 'aumu', subtype: 'drum', manufacturer: 'Test', name: 'Test Drums', maker: 'Test', on: true };
  const on = (drums: Partial<Drums> = {}) => {
    const { s, track } = withDrums(song());
    const beats = { other: { swing: 0, steps: { kick: [1, 0, 0, 0, 2], snare: [0, 0, 0, 0, 1], bass: [6] } } };
    return drumPlan(s, { ...track, drums: { beats, instrument: APP, ...drums } })!;
  };

  it("sends each hit as its row's note, as hard as it was, with no 808", () => {
    const plan = on();
    expect(plan.instrument).toEqual(APP);
    expect(plan.bass).toEqual([]);
    expect(plan.notes.slice(0, 3).map((n) => [n.pitch, n.start, n.velocity])).toEqual([[36, 0, 88], [36, 0.5, 120], [38, 0.5, 88]]);
    expect(on({ rows: { kick: { note: 24 } } }).notes[0].pitch).toBe(24);
    expect(on({ rows: { kick: { db: 6 } } }).notes[1].velocity).toBe(127);
    expect(plan.played - on({ instrument: { ...APP, on: false } }).played).toBeCloseTo(INSTRUMENT_TAIL - DRUM_TAIL);
  });

  it('is made again when a note, the app or its settings change, never sharing a name with the kit', () => {
    const keys = [on(), on({ rows: { kick: { note: 24 } } }), on({ instrument: { ...APP, subtype: 'othr' } }), on({ instrument: { ...APP, state: 'plugins/x.aupreset' } }), on({ instrument: { ...APP, on: false } })].map((p) => p.key);
    expect(new Set(keys).size).toBe(5);
    expect(on().key).toBe(keys[0]);
  });
});
