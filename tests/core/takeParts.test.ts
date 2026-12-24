import { describe, expect, it } from 'vitest';
import { cleanSamples, cleanWork, cleanedSource, learnNoise, noiseReads, placeCleaned, quietMoments, stillCleaning, cleanRefusal } from '../../src/core/clean';
import { addTake, addTrack, editTrack, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import {
  LONGEST_HELD,
  PART_STEP,
  asLong,
  framesOfParts,
  madeCopyFile,
  partFrames,
  partReads,
  placeInParts,
  playedParts,
} from '../../src/core/takeParts';
import { tightenFiles, tightenInSong, ONSET_BUCKET } from '../../src/core/tighten';
import { playedAudio, scheduleOf } from '../../src/core/timeline';
import { TUNE_ANALYSIS_RATE, TUNE_HOP, notesToHear, placeTuned, stillTuning, trackPitch, tuneRefusal, tuneStart, tuneWithPitch, tuneWork } from '../../src/core/tune';
import type { Clip, Song, Take } from '../../src/core/types';

const NOW = new Date(2026, 11, 24, 12);
const FRAME = TUNE_HOP / TUNE_ANALYSIS_RATE;
const LONG = 2400;

const take = (id: string, duration: number): Take => ({ id, name: `Take ${id}`, file: `audio/${id}.m4a`, duration, recordedAt: NOW.toISOString(), note: '', starred: false });
const clip = (id: string, offset: number, length: number, start = 0): Clip => ({ id, takeId: 'a', start, offset, length });

function run<T>(g: Generator<number, T>): T {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
}

/** A song whose one track, Vocal, plays `clips` of a take `duration` long. */
function songOf(clips: Clip[], duration = LONG): Song {
  const song = addTake(addTrack(newSong('Song', NOW), { ...newTrack('Vocal', NOW), id: 'vox' }, NOW), take('a', duration), NOW);
  return { ...song, tracks: [{ ...song.tracks[0], clips }] };
}

describe('the parts of a long take that are played', () => {
  it('leaves a take short enough to hold whole', () => {
    expect(playedParts(take('a', LONGEST_HELD), [clip('1', 10, 5)])).toBeNull();
    expect(playedParts(take('a', LONG), [])).toBeNull();
  });

  it('starts and ends each on the grid, a little outside the clip', () => {
    expect(PART_STEP / FRAME).toBeCloseTo(500, 9);
    const [part, ...rest] = playedParts(take('a', LONG), [clip('1', 1000, 20)])!;
    expect(rest).toEqual([]);
    expect(part.from).toBeLessThanOrEqual(998);
    expect(part.to).toBeGreaterThanOrEqual(1022);
    expect(part.to - part.from).toBeLessThan(20 + 4 + 2 * PART_STEP);
    // Trimmed a little, it's the same part, so nothing is made again.
    expect(playedParts(take('a', LONG), [clip('1', 1000.4, 19)])).toEqual([part]);
    // Never outside the take.
    expect(playedParts(take('a', LONG), [clip('1', 0.5, 5)])![0].from).toBe(0);
    expect(playedParts(take('a', LONG), [clip('1', LONG - 5, 5)])![0].to).toBe(LONG);
  });

  it('joins clips that touch, and keeps ones far apart to themselves', () => {
    expect(playedParts(take('a', LONG), [clip('1', 1000, 20), clip('2', 1020, 20), clip('3', 60, 10), { ...clip('4', 500, 9), takeId: 'b' }])).toHaveLength(2);
  });

  it('never joins more than can be held, and still has every clip whole in one part', () => {
    const clips = Array.from({ length: 9 }, (_, i) => clip(`${i}`, 100 + i * 100, 100));
    const parts = playedParts(take('a', LONG), clips)!;
    for (const p of parts) expect(p.to - p.from).toBeLessThanOrEqual(LONGEST_HELD);
    for (const c of clips) expect(placeInParts(parts, c.offset, c.length)).not.toBeNull();
  });

  it('says where a clip is in a file of the parts, or that it is not there', () => {
    const parts = [
      { from: 10, to: 30 },
      { from: 100, to: 140 },
    ];
    expect(placeInParts(parts, 12, 5)).toBeCloseTo(2, 9);
    expect(placeInParts(parts, 110, 30)).toBeCloseTo(30, 9);
    expect(placeInParts(parts, 25, 10)).toBeNull();
    expect(partReads([{ from: 100, to: 120 }], parts)).toEqual([{ from: 100, to: 120, at: 20 }]);
    expect(partReads([{ from: 100, to: 150 }], parts)).toBeNull();
    expect(partReads([{ from: 100, to: 150 }], null)).toEqual([{ from: 100, to: 150, at: 100 }]);
  });

  it('counts the frames of each part so none starts late', () => {
    const parts = Array.from({ length: 40 }, (_, i) => ({ from: i * 3 * PART_STEP, to: (i * 3 + 1) * PART_STEP }));
    const frames = partFrames(parts, 44100);
    let at = 0;
    parts.forEach((p, i) => {
      expect(Math.abs(at - placeInParts(parts, p.from, 1)! * 44100)).toBeLessThanOrEqual(0.5 + 1e-6);
      at += frames[i];
    });
    expect([...asLong(new Float32Array([1, 2, 3]), 2)]).toEqual([1, 2]);
    expect([...asLong(new Float32Array([1, 2, 3]), 4)]).toEqual([1, 2, 3, 0]);
  });
});

describe('a track that plays a short clip of a long take', () => {
  const tune = { ...tuneStart('G'), on: true };
  const clean = { on: true, hiss: 2, hum: 60 as const };

  it('is tuned in the part it plays, and plays the copy from the right place', () => {
    const s = editTrack(songOf([clip('1', 1000, 20, 4), clip('2', 2000, 10, 30)]), 'vox', { tune }, NOW);
    const [work, ...rest] = tuneWork(s, s.tracks[0]);
    expect(rest).toEqual([]);
    expect(work.reads).toHaveLength(2);
    expect(tuneRefusal(work.take, s.tracks[0])).toBeNull();
    // A mix waits for it, where it used to go out as sung.
    expect(stillTuning(s)).toBe("Vocal is still being tuned. Try again when it's done.");
    const parts = work.reads!.map(({ from, to }) => ({ from, to }));
    const file = madeCopyFile('tuned', work.key, 'm4a', parts);
    expect(file).toBe(`tuned-parts/${work.key}.m4a`);
    const done = placeTuned(s, 'vox', 'a', { key: work.key, file, parts }, NOW);
    expect(stillTuning(done)).toBeNull();
    const [first, second] = scheduleOf(done);
    expect(first).toMatchObject({ file, start: 4, length: 20 });
    expect(first.offset).toBeCloseTo(1000 - parts[0].from, 6);
    expect(second.offset).toBeCloseTo(parts[0].to - parts[0].from + 2000 - parts[1].from, 6);
    // Made longer than the copy holds, it plays as recorded until it's made again.
    expect(playedAudio(done.tracks[0], work.take, { offset: 1000, length: 60 })).toEqual({ file: 'audio/a.m4a', offset: 1000 });
    const back = parseSong(serializeSong(done));
    expect(back.tracks[0].tuned).toEqual(done.tracks[0].tuned);
  });

  it('is cleaned first, and tuned from the cleaned part', () => {
    const s = editTrack(songOf([clip('1', 1000, 20)]), 'vox', { tune, clean }, NOW);
    expect(tuneWork(s, s.tracks[0])).toEqual([]);
    expect(stillCleaning(s)).not.toBeNull();
    // The notes are read from the recording meanwhile, in the same part.
    expect(notesToHear(s.tracks[0], s.takes[0])).toMatchObject({ file: 'audio/a.m4a', reads: [{ at: playedParts(s.takes[0], s.tracks[0].clips)![0].from }] });
    const [work] = cleanWork(s, s.tracks[0]);
    const file = madeCopyFile('cleaned', work.key, 'm4a', work.parts);
    const cleaned = placeCleaned(s, 'vox', 'a', { key: work.key, file, parts: work.parts! }, NOW);
    expect(stillCleaning(cleaned)).toBeNull();
    expect(cleanedSource(cleaned.tracks[0], s.takes[0])).toMatchObject({ file });
    const [tuned] = tuneWork(cleaned, cleaned.tracks[0]);
    expect(tuned.file).toBe(file);
    expect(tuned.reads).toEqual([{ ...work.parts![0], at: 0 }]);
  });

  it('refuses only a clip too long to hold, and says to split it', () => {
    const s = editTrack(songOf([clip('1', 10, LONGEST_HELD + 1)]), 'vox', { tune, clean }, NOW);
    expect(tuneRefusal(s.takes[0], s.tracks[0])).toBe('Vocal has a clip that plays more than 5 minutes of Take a, the most pitch correction can tune. Split the clip into shorter ones.');
    expect(cleanRefusal(s.takes[0], s.tracks[0])).toBe('Vocal has a clip that plays more than 5 minutes of Take a, the most Clean up can clean. Split the clip into shorter ones.');
    expect(stillCleaning(s)).toBeNull();
    expect(stillTuning(s)).toBeNull();
    // A version of the whole take is still judged on the whole of it.
    expect(tuneRefusal(s.takes[0])).toBe('Take a is longer than 5 minutes, the longest take pitch correction can tune.');
  });

  it("reads no copy without its parts, or outside its folder", () => {
    const s = songOf([clip('1', 1000, 20)]);
    const raw = JSON.parse(serializeSong(s)) as { tracks: { tuned?: unknown }[] };
    for (const made of [{ key: 'k', file: 'tuned-parts/k.m4a' }, { key: 'k', file: 'tuned-parts/k.m4a', parts: [{ from: 5, to: 2 }] }, { key: 'k', file: 'elsewhere/k.m4a', parts: [{ from: 0, to: 2 }] }]) {
      raw.tracks[0].tuned = { a: made };
      expect(parseSong(JSON.stringify(raw)).tracks[0].tuned).toBeUndefined();
    }
  });

  it('is tightened by the notes where the copy has them', () => {
    const parts = [{ from: 990, to: 1030 }];
    const file = 'tuned-parts/k.m4a';
    const s: Song = { ...songOf([clip('1', 1000, 8)]), bpm: 120 };
    const played: Song = { ...s, tracks: [{ ...s.tracks[0], tune, tuned: { a: { key: 'k', file, parts } } }] };
    // Four notes, each a little late, as loud buckets in quiet ones.
    const levelsFrom = (start: number, seconds: number) => {
      const levels = new Array<number>(Math.round(seconds / ONSET_BUCKET)).fill(0.001);
      for (const at of [1000.5, 1002.06, 1004.07, 1006.06]) for (let i = 0; i < 20; i++) levels[Math.round((at - start) / ONSET_BUCKET) + i] = 0.5 * 0.85 ** i;
      return levels;
    };
    const tighten = (song: Song, name: string, levels: number[]) => {
      let n = 0;
      return tightenInSong({ song, clipId: '1', whole: false, made: [], levels: { [name]: levels }, bpm: 120, grid: 4, swing: 0, strength: 1, newId: () => `n${n++}`, now: NOW })!;
    };
    expect(tightenFiles(played, '1', false)).toEqual([file]);
    const asRecorded = tighten(s, 'audio/a.m4a', levelsFrom(0, 1010));
    const fromCopy = tighten(played, file, levelsFrom(990, 40));
    expect(asRecorded.result.moved).toBeGreaterThan(0);
    expect(fromCopy.result.moved).toBe(asRecorded.result.moved);
    fromCopy.pieces.forEach((p, i) => {
      expect(p.offset).toBeCloseTo(asRecorded.pieces[i].offset, 6);
      expect(p.start).toBeCloseTo(asRecorded.pieces[i].start, 6);
    });
  });
});

describe('a part tuned or cleaned on its own', () => {
  /** Sharp A3s and gaps, all the way through. */
  const sung = (seconds: number, rate: number) => {
    const out = new Float32Array(Math.round(seconds * rate));
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const phase = 2 * Math.PI * 224 * t;
      if (t % 2 < 1.6) out[i] = 0.3 * Math.sin(phase) + 0.15 * Math.sin(2 * phase) + 0.08 * Math.sin(3 * phase);
    }
    return out;
  };
  const rate = 22050;
  const seconds = 4 * PART_STEP;
  const part = { from: PART_STEP, to: 2 * PART_STEP };
  const cut = (s: Float32Array, r: number) => s.slice(Math.round(part.from * r), Math.round(part.to * r));

  it('is tuned as it would be in the whole take, notes moved by hand included', () => {
    const full = sung(seconds, rate);
    const whole = run(trackPitch(sung(seconds, TUNE_ANALYSIS_RATE)));
    const inPart = framesOfParts(seconds, FRAME, [part], [run(trackPitch(cut(sung(seconds, TUNE_ANALYSIS_RATE), TUNE_ANALYSIS_RATE)))]);
    expect(inPart).toHaveLength(whole.length);
    expect(inPart.slice(0, 500).every(Number.isNaN)).toBe(true);
    for (let j = 520; j < 980; j++) expect(Number.isNaN(inPart[j]) ? -1 : inPart[j]).toBeCloseTo(Number.isNaN(whole[j]) ? -1 : whole[j], 1);
    const settings = { ...tuneStart('C'), speed: 4, amount: 4 };
    // The note sung at 14 s, moved a little later.
    const notes = { edits: [{ start: 14, end: 15.6, to: null, drift: 0, vibrato: 2, move: 0.1 }], splits: [] };
    const [a] = run(tuneWithPitch(whole, TUNE_ANALYSIS_RATE, [full], rate, settings, notes));
    const [b] = run(tuneWithPitch(inPart, TUNE_ANALYSIS_RATE, [cut(full, rate)], rate, settings, notes, { from: part.from, duration: seconds }));
    /** The gaps between notes from 11.5 to 18.5 s: where each starts and ends, in seconds into the take. */
    const gaps = (samples: Float32Array, from: number) => {
      const out: { from: number; to: number }[] = [];
      let quiet: number | null = null;
      for (let i = Math.round((11.5 - from) * rate); i < Math.round((18.5 - from) * rate); i++) {
        if (Math.abs(samples[i]) < 0.02) quiet ??= i;
        else {
          if (quiet !== null && i - quiet > 0.03 * rate) out.push({ from: quiet / rate + from, to: i / rate + from });
          quiet = null;
        }
      }
      return out;
    };
    const [inWhole, inIts] = [gaps(a, 0), gaps(b, part.from)];
    expect(inWhole).toHaveLength(4);
    expect(inIts).toHaveLength(4);
    // Slices are laid one after another from where the sound starts, so a note can begin or end a slice (two
    // cycles of the voice, 9 ms here) apart in the two. Nothing else about it may differ.
    const slice = 2 / 224 + 0.001;
    inWhole.forEach((g, k) => {
      expect(Math.abs(inIts[k].from - g.from)).toBeLessThan(slice);
      expect(Math.abs(inIts[k].to - g.to)).toBeLessThan(slice);
    });
    const level = (s: Float32Array, from: number, at: number) => Math.sqrt(s.slice(Math.round((at - from) * rate), Math.round((at + 0.05 - from) * rate)).reduce((sum, v) => sum + v * v, 0) / (0.05 * rate));
    let compared = 0;
    for (let at = 12; at < 18; at += 0.05) {
      if ([...inWhole, ...inIts].some((g) => at < g.to + 0.02 && at + 0.05 > g.from - 0.02)) continue;
      expect(level(b, part.from, at)).toBeCloseTo(level(a, 0, at), 2);
      compared++;
    }
    expect(compared).toBeGreaterThan(60);
  });

  it('learns the hiss of a long take from short pieces of its quiet, through all of it', () => {
    expect(noiseReads([{ from: 0.2, to: 1 }])).toEqual({ reads: [{ from: 0, to: 1 }], quiet: [{ from: 0.2, to: 1 }] });
    const { reads, quiet } = noiseReads([
      { from: 0, to: 30 },
      { from: 600, to: 640 },
      { from: 2000, to: 2060 },
    ]);
    expect(reads.reduce((sum, r) => sum + r.to - r.from, 0)).toBeLessThan(20);
    expect(quiet).toHaveLength(reads.length);
    for (const [from, to] of [[0, 30], [600, 640], [2000, 2060]]) expect(reads.some((r) => r.to > from && r.to <= to)).toBe(true);
    reads.forEach((r, i) => expect(quiet[i].to - quiet[i].from).toBeLessThanOrEqual(r.to - r.from + 1e-9));
  });

  it('takes out as much hiss as it would from the whole take', () => {
    const n = Math.round(24 * rate);
    let seed = 7;
    const take = sung(24, rate).map((v, i) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (i < 4 * rate ? 0 : v) + 0.01 * (seed / 2 ** 31 - 1);
    });
    expect(take).toHaveLength(n);
    const quiet = quietMoments(take, rate);
    expect(quiet.length).toBeGreaterThan(0);
    const settings = { hiss: 3, hum: null };
    const [whole] = run(cleanSamples([take], rate, settings, quiet));
    const some = noiseReads(quiet);
    const joined = Float32Array.from(some.reads.flatMap((r) => [...take.slice(Math.round(r.from * rate), Math.round(r.to * rate))]));
    const noise = run(learnNoise([joined], rate, null, some.quiet));
    const [inPart] = run(cleanSamples([cut(take, rate)], rate, settings, quiet, noise));
    const level = (s: Float32Array, from: number, to: number) => Math.sqrt(s.slice(Math.round(from * rate), Math.round(to * rate)).reduce((sum, v) => sum + v * v, 0) / ((to - from) * rate));
    // The gap in the singing from 13.7 to 13.9 s, where only the hiss is left.
    const left = level(inPart, 13.7 - part.from, 13.9 - part.from) / level(whole, 13.7, 13.9);
    expect(left).toBeGreaterThan(0.7);
    expect(left).toBeLessThan(1.4);
    expect(level(inPart, 13.7 - part.from, 13.9 - part.from)).toBeLessThan(level(take, 13.7, 13.9) * 0.5);
  });
});
