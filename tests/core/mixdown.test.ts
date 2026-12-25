import { describe, expect, it } from 'vitest';
import { tuneStart } from '../../src/core/tune';
import { fromDb, toDb } from '../../src/core/loudness';
import { MOST_VOLUME } from '../../src/core/volume';
import {
  addMerge,
  CEILING_DB,
  correctedPlan,
  correctedToward,
  limitedDb,
  liveMaster,
  loudnessTarget,
  MATCHED_LOUDNESS,
  NO_MASTER,
  masterPlan,
  mergedName,
  mergeGain,
  mergePlan,
  mixExportFormat,
  mixReport,
  parseMixFormat,
  MOST_GAIN_DB,
  planGainDb,
  planToward,
  stemName,
  stemFileName,
  stemRenders,
  stemsPlan,
  mergeVolume,
  type MixMeasure,
} from '../../src/core/mixdown';
import { DEFAULT_EFFECTS, reverbSpaceOf } from '../../src/core/effects';
import { newSong } from '../../src/core/song';
import type { Clip, Song, Take, Track } from '../../src/core/types';
import { songInARoom } from '../support/realRoom';

const NOW = new Date(2026, 11, 11, 12);

function take(id: string, duration: number): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}
function track(id: string, clips: Clip[], extra: Partial<Track> = {}): Track {
  return { id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra };
}
function clip(id: string, takeId: string, start: number, length: number): Clip {
  return { id, takeId, start, offset: 0, length };
}
function song(tracks: Track[], takes: Take[]): Song {
  return { ...newSong('T', NOW), tracks, takes };
}

/** A measure of steady sound at `lufs` for 10 seconds, with its loudest sample at `peakDb` and its true peak at `truePeakDb` (the same unless given). */
function measure(lufs: number, peakDb: number, truePeakDb = peakDb): MixMeasure {
  return { peak: fromDb(peakDb), truePeak: fromDb(truePeakDb), blocks: Array.from({ length: 100 }, () => Math.pow(10, (lufs + 0.691) / 10)) };
}

describe('liveMaster', () => {
  it('keeps the same net gain whether or not the plan needed the limiter', () => {
    // A quiet take: turned up 10 dB with its true peak still under the ceiling, so no limiter in the plan.
    const quiet = masterPlan(MATCHED_LOUDNESS, measure(-24, -20));
    expect(quiet.limiter).toBe(false);
    const live = liveMaster(quiet);
    expect(live.limiter).toBe(true);
    expect(live.gain).toBeLessThanOrEqual(1);
    expect(planGainDb(live)).toBeCloseTo(planGainDb(quiet));
  });

  it('leaves a plan that already uses the limiter as it is', () => {
    const peaky = masterPlan(MATCHED_LOUDNESS, measure(-24, -8));
    expect(peaky.limiter).toBe(true);
    expect(liveMaster(peaky)).toEqual(peaky);
  });

  it('turns a loud mix down, never past what the mixer can do', () => {
    const loud = liveMaster(masterPlan(MATCHED_LOUDNESS, measure(-8, -0.5)));
    expect(planGainDb(loud)).toBeLessThan(0);
    expect(loud.gain).toBeLessThanOrEqual(1);
  });

  it('has a no-gain plan for when loudness is not matched', () => {
    expect(NO_MASTER.limiter).toBe(false);
    expect(planGainDb(NO_MASTER)).toBeCloseTo(0);
  });
});

describe('masterPlan', () => {
  it('as mixed, leaves a mix alone unless its true peak goes past the ceiling', () => {
    expect(masterPlan('asis', measure(-20, -3))).toEqual({ limiter: false, preGain: 0, gain: 1, ceiling: CEILING_DB });
    expect(toDb(masterPlan('asis', measure(-10, 3)).gain)).toBeCloseTo(CEILING_DB - 3);
    // Samples under full scale, but the wave between them over the ceiling: turned down to it.
    const between = masterPlan('asis', measure(-10, -1.5, 0.8));
    expect(between.limiter).toBe(false);
    expect(toDb(between.gain)).toBeCloseTo(CEILING_DB - 0.8);
    expect(masterPlan('asis', measure(-10, -1.5, -1.2)).gain).toBe(1);
  });

  it('turns a quiet mix up to the target when its peaks stay under the ceiling', () => {
    const plan = masterPlan('streaming', measure(-20, -10));
    expect(plan.limiter).toBe(false);
    expect(toDb(plan.gain)).toBeCloseTo(6);
  });

  it('turns a mix down to the target', () => {
    const plan = masterPlan('streaming', measure(-8, -0.5));
    expect(plan.limiter).toBe(false);
    expect(toDb(plan.gain)).toBeCloseTo(-6);
  });

  it('runs the limiter when the gain would push peaks past the ceiling, with the gain going in before it', () => {
    const plan = masterPlan('loud', measure(-16, -3));
    expect(plan.limiter).toBe(true);
    expect(planGainDb(plan)).toBeCloseTo(7);
    expect(plan.preGain).toBeCloseTo(7 - CEILING_DB);
    expect(toDb(plan.gain)).toBeCloseTo(CEILING_DB);
  });

  it('decides by the true peak, not only the samples', () => {
    // Samples 2 dB under the ceiling once turned up, but the wave between them 0.5 dB over it.
    expect(masterPlan('streaming', measure(-20, -9, -6.5)).limiter).toBe(true);
    expect(masterPlan('streaming', measure(-20, -9, -7.5)).limiter).toBe(false);
  });

  it('turns a very quiet mix up only so far', () => {
    expect(planGainDb(masterPlan('streaming', measure(-60, -40)))).toBeCloseTo(MOST_GAIN_DB);
  });

  it('leaves a mix too short or silent to measure at its own level', () => {
    expect(masterPlan('streaming', { peak: 0, truePeak: 0, blocks: [] })).toEqual({ limiter: false, preGain: 0, gain: 1, ceiling: CEILING_DB });
  });
});

describe('planToward', () => {
  it('aims at any loudness, as masterPlan aims at its choice', () => {
    const first = measure(-18, -8);
    expect(planToward(-14, first)).toEqual(masterPlan('streaming', first));
    expect(planGainDb(planToward(-16, first))).toBeCloseTo(2);
    expect(planToward(null, first)).toEqual(masterPlan('asis', first));
    expect(loudnessTarget('loud')).toBe(-9);
    expect(loudnessTarget('asis')).toBeNull();
  });

  it('is corrected toward the same target', () => {
    const first = measure(-12, -2);
    const plan = planToward(-10, first);
    expect(planGainDb(correctedToward(-10, plan, first, measure(-10.5, -1))!)).toBeCloseTo(planGainDb(plan) + 0.5);
    expect(correctedToward(null, plan, first, first)).toBeNull();
  });

  it('says how far the limiter pulls the loudest sample down', () => {
    const first = measure(-18, -3);
    // Turned up 4 dB puts the loudest sample at +1, held at the -1 ceiling.
    expect(limitedDb(planToward(-14, first), first)).toBeCloseTo(2);
    expect(limitedDb(planToward(-20, first), first)).toBe(0);
  });
});

describe('correctedPlan', () => {
  it('turns a limited mix up by what it came out short of the target', () => {
    const first = measure(-16, -3);
    const plan = masterPlan('loud', first);
    const fixed = correctedPlan('loud', plan, first, measure(-9.8, -1))!;
    expect(fixed.limiter).toBe(true);
    expect(planGainDb(fixed)).toBeCloseTo(7.8);
  });

  it("lowers the limiter's ceiling by however far the true peak still went over, keeping the loudness", () => {
    const first = measure(-16, -3);
    const plan = masterPlan('loud', first);
    const fixed = correctedPlan('loud', plan, first, measure(-9, -1, -0.4))!;
    expect(fixed.ceiling).toBeCloseTo(CEILING_DB - 0.6);
    expect(toDb(fixed.gain)).toBeCloseTo(CEILING_DB - 0.6);
    expect(planGainDb(fixed)).toBeCloseTo(7);
  });

  it('lowers the ceiling only so far', () => {
    const first = measure(-16, -3);
    const plan = masterPlan('loud', first);
    expect(correctedPlan('loud', plan, first, measure(-9, -1, 4))!.ceiling).toBe(-3);
  });

  it('has nothing to correct without the limiter, or as mixed', () => {
    const first = measure(-20, -10);
    expect(correctedPlan('streaming', masterPlan('streaming', first), first, measure(-14, -4))).toBeNull();
    expect(correctedPlan('asis', masterPlan('asis', first), first, first)).toBeNull();
  });
});

describe('mixReport', () => {
  it('says what was written, and how far the limiter pulled the loudest moment down', () => {
    const first = measure(-16, -3);
    const plan = masterPlan('loud', first);
    const report = mixReport(plan, first, measure(-9, -1.2, -1));
    expect(report.loudness).toBeCloseTo(-9);
    expect(report.truePeakDb).toBeCloseTo(-1);
    expect(report.limited).toBeCloseTo(-3 + 7 - CEILING_DB);
  });

  it("has no limiter line when it didn't run, and no loudness for silence", () => {
    const silent = { peak: 0, truePeak: 0, blocks: [] };
    const report = mixReport({ limiter: false, preGain: 0, gain: 1, ceiling: CEILING_DB }, silent, silent);
    expect(report).toEqual({ loudness: null, truePeakDb: null, limited: null });
  });
});

describe('stems in both sounds', () => {
  it('renders the mix, then as recorded, and marks the recorded file only when both are made', () => {
    expect(stemRenders('both')).toEqual(['mix', 'dry']);
    expect(stemRenders('dry')).toEqual(['dry']);
    expect(stemFileName('Porch Light - 01 gtr', 'dry', 'both')).toBe('Porch Light - 01 gtr (as recorded)');
    expect(stemFileName('Porch Light - 01 gtr', 'mix', 'both')).toBe('Porch Light - 01 gtr');
    expect(stemFileName('Porch Light - 01 gtr', 'dry', 'dry')).toBe('Porch Light - 01 gtr');
  });
});

describe('stemsPlan', () => {
  const s = {
    ...song(
      [
        track('gtr', [clip('c1', 'a', 4, 10)], {
          volume: 0.5,
          pan: -0.4,
          muted: true,
          effects: { ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.5, ...reverbSpaceOf('hall') } },
          volumeLine: { on: true, points: [{ at: 5, db: 0 }, { at: 9, db: -6 }] },
        }),
        track('vox', [clip('c2', 'b', 6, 8)], { solo: true }),
        track('empty', []),
      ],
      [take('a', 10), take('b', 8)],
    ),
    title: 'Porch Light',
  };

  it('makes one file per picked track with clips, all from the start and as long as the longest', () => {
    const plan = stemsPlan(s, ['gtr', 'vox', 'empty'], 'mix', {})!;
    expect(plan.stems.map((x) => x.name)).toEqual(['Porch Light - 01 gtr', 'Porch Light - 02 vox']);
    // The guitar's hall rings on 2.4 seconds, after a 20 ms wait, past its end at 14.
    expect(plan.length).toBeCloseTo(16.42);
    expect(plan.stems[0].schedule.map((c) => [c.trackId, c.start])).toEqual([['gtr', 4]]);
    expect(plan.stems[1].schedule.map((c) => [c.trackId, c.start])).toEqual([['vox', 6]]);
  });

  it("as in the mix, keeps each track's volume, pan and effects, whatever mute and solo say", () => {
    const [gtr] = stemsPlan(s, ['gtr'], 'mix', {})!.stems;
    expect(gtr.mix).toHaveLength(1);
    expect(gtr.mix[0]).toMatchObject({ trackId: 'gtr', gain: 0.5, pan: -0.4, reverbOn: true, volumeLine: [5, 0, 9, -6] });
  });

  it('as recorded, has no volume, pan or effects, and no reverb tail', () => {
    const plan = stemsPlan(s, ['gtr'], 'dry', {})!;
    expect(plan.stems[0].mix[0]).toMatchObject({ trackId: 'gtr', gain: 1, pan: 0, reverbOn: false, echoOn: false, compOn: false, volumeLine: [] });
    expect(plan.length).toBe(14);
  });

  it('runs as long as the stems picked, not a longer track left out', () => {
    // The vocal ends at 14 too; the guitar, not picked, would ring on past it.
    expect(stemsPlan(s, ['vox'], 'mix', {})!.length).toBe(14);
    expect(stemsPlan({ ...s, tracks: [...s.tracks, track('late', [clip('c3', 'b', 40, 8)])] }, ['vox'], 'dry', {})!.length).toBe(14);
  });

  it('as in the mix, carries each track\'s share of the song reverb; as recorded, none', () => {
    const sent = { ...s, songReverb: { on: true, ...reverbSpaceOf('room') }, tracks: s.tracks.map((t) => (t.id === 'vox' ? { ...t, songReverbSend: 0.4 } : t)) };
    const mix = stemsPlan(sent, ['gtr', 'vox'], 'mix', {})!;
    expect(mix.songReverb).toMatchObject({ on: true, decay: 0.8 });
    expect(mix.stems.map((x) => x.mix[0].send)).toEqual([0, 0.4]);
    const dry = stemsPlan(sent, ['vox'], 'dry', {})!;
    expect(dry.songReverb.on).toBe(false);
    expect(dry.stems[0].mix[0].send).toBe(0);
  });

  it("as in the mix, goes through the whole mix's EQ and Width but not its Glue; as recorded, none of them", () => {
    const whole = { ...s, wholeMix: { eq: { ...DEFAULT_EFFECTS.eq, on: true, bands: [{ kind: 'high' as const, on: true, at: 5000, db: 3, width: 1 }] }, saturation: { on: true, amount: 0.5 }, glue: { on: true, amount: 0.5 }, width: { on: true, amount: 1.5 } } };
    expect(stemsPlan(whole, ['gtr'], 'mix', {})!.wholeMix).toMatchObject({ eqOn: true, eqBands: [{ kind: 'high', frequency: 5000, gain: 3, bandwidth: 1 }], glueOn: false, widthOn: true, widthSides: 1.5, saturationOn: false });
    expect(stemsPlan(whole, ['gtr'], 'dry', {})!.wholeMix).toMatchObject({ eqOn: false, glueOn: false, widthOn: false });
  });

  it('as in the mix, plays the tuned copies; as recorded, the takes as sung', () => {
    const tuned = { ...s, tracks: s.tracks.map((t) => (t.id === 'vox' ? { ...t, tune: { ...tuneStart('G'), on: true }, tuned: { b: { key: 'k', file: 'tuned/k.m4a' } } } : t)) };
    expect(stemsPlan(tuned, ['vox'], 'mix', {})!.stems[0].schedule.map((c) => c.file)).toEqual(['tuned/k.m4a']);
    expect(stemsPlan(tuned, ['vox'], 'dry', {})!.stems[0].schedule.map((c) => c.file)).toEqual(['audio/b.m4a']);
  });

  it("never includes a reference track (a cover's original recording)", () => {
    const withRef = { ...s, tracks: [...s.tracks, track('orig', [clip('c9', 'a', 0, 10)], { reference: true })] };
    expect(stemsPlan(withRef, ['vox', 'orig'], 'mix', {})!.stems.map((x) => x.trackId)).toEqual(['vox']);
    expect(stemsPlan(withRef, ['orig'], 'mix', {})).toBeNull();
  });

  it('is nothing when no picked track has a clip', () => {
    expect(stemsPlan(s, ['empty'], 'mix', {})).toBeNull();
    expect(stemsPlan(s, [], 'mix', {})).toBeNull();
  });
});

describe('stemName', () => {
  it("numbers the track after the song, and keeps out what a file name can't hold", () => {
    expect(stemName('Porch Light', 3, 'Vocal')).toBe('Porch Light - 03 Vocal');
    expect(stemName('A/B', 12, 'Lead: take 2')).toBe('A-B - 12 Lead- take 2');
  });

  it('gives every stem of a song with a long title a name of its own, the number always in it', () => {
    const title = 'The Long Way Home From The Harbor Lights On A Wednesday Night In November Again';
    const names = [1, 2, 3, 12].map((n) => stemName(title, n, 'Background vocals, the higher harmony'));
    expect(new Set(names).size).toBe(4);
    for (const name of names) expect(name.length).toBeLessThanOrEqual(80);
    expect(names[1].startsWith(`${title.slice(0, 54)} - 02 Background vocals`)).toBe(true);
    // A title that fits is kept whole.
    expect(stemName('x'.repeat(54), 1, 'Vocal')).toBe(`${'x'.repeat(54)} - 01 Vocal`);
  });
});

describe('mergeGain', () => {
  it('only ever brings a merge down, and only when it would clip', () => {
    expect(mergeGain(0.3)).toBe(1);
    expect(mergeGain(2) * 2).toBeCloseTo(0.99);
  });
});

describe('mergePlan', () => {
  const s = song(
    [
      track('gtr', [clip('c1', 'a', 4, 10)], { volume: 0.5, muted: true }),
      track('vox', [clip('c2', 'b', 6, 8)], { pan: -0.5 }),
      track('bass', [clip('c3', 'c', 0, 20)], { solo: true }),
    ],
    [take('a', 10), take('b', 8), take('c', 20)],
  );

  it('mixes only the chosen tracks, from their first clip, whatever mute and solo say', () => {
    const plan = mergePlan(s, ['gtr', 'vox'], {})!;
    expect(plan.start).toBe(4);
    expect(plan.length).toBe(10);
    expect(plan.schedule.map((c) => [c.trackId, c.start])).toEqual([
      ['gtr', 0],
      ['vox', 2],
    ]);
    expect(plan.mix.map((m) => [m.trackId, m.gain, m.pan])).toEqual([
      ['gtr', 0.5, 0],
      ['vox', 1, -0.5],
    ]);
  });

  it('keeps a volume line in song time, since the merge is rendered from its start', () => {
    const lined = { ...s, tracks: s.tracks.map((t) => (t.id === 'vox' ? { ...t, volumeLine: { on: true, points: [{ at: 8, db: -6 }] } } : t)) };
    expect(mergePlan(lined, ['gtr', 'vox'], {})!.mix[1].volumeLine).toEqual([8, -6]);
  });

  it('puts in the song reverb only for the merged tracks that send to it', () => {
    const sent = { ...s, tracks: s.tracks.map((t) => (t.id === 'bass' ? { ...t, songReverbSend: 0.5 } : t)) };
    expect(mergePlan(sent, ['gtr', 'vox'], {})!.songReverb.on).toBe(false);
    expect(mergePlan(sent, ['bass', 'vox'], {})!.songReverb.on).toBe(true);
    // The bass's last clip ends at 20; the hall rings on 2.4 seconds after a 20 ms wait.
    expect(mergePlan(sent, ['bass'], {})!.length).toBeCloseTo(22.42);
  });

  it('is nothing for tracks with no clips', () => {
    expect(mergePlan(song([track('empty', [])], []), ['empty'], {})).toBeNull();
    expect(mergePlan(s, [], {})).toBeNull();
  });
});

describe('addMerge', () => {
  it('adds the take on a new track after the merged ones, and mutes them', () => {
    const s = song(
      [track('gtr', [clip('c1', 'a', 4, 10)]), track('vox', [clip('c2', 'b', 6, 8)], { solo: true }), track('keys', [])],
      [take('a', 10), take('b', 8)],
    );
    const merged = take('m', 10);
    const out = addMerge(s, ['gtr', 'vox'], { ...merged, name: 'gtr + vox' }, 4, 1, NOW);
    expect(out.tracks.map((t) => t.name)).toEqual(['gtr', 'vox', 'gtr + vox', 'keys']);
    expect(out.tracks.map((t) => t.muted)).toEqual([true, true, false, false]);
    expect(out.tracks.map((t) => t.solo)).toEqual([false, false, true, false]);
    expect(out.tracks[2].clips).toEqual([{ id: expect.any(String), takeId: 'm', start: 4, offset: 0, length: 10 }]);
    expect(out.takes.map((t) => t.id)).toEqual(['a', 'b', 'm']);
    expect(s.tracks[0].muted).toBe(false);
    expect(out.tracks[2].volume).toBe(1);
  });

  it('turns the new track up by what keeping the file from clipping took off, so it plays as loud as the tracks did', () => {
    const s = song([track('gtr', [clip('c1', 'a', 0, 10)]), track('vox', [clip('c2', 'b', 0, 8)])], [take('a', 10), take('b', 8)]);
    const gain = mergeGain(fromDb(4));
    const out = addMerge(s, ['gtr', 'vox'], take('m', 10), 0, gain, NOW);
    expect(out.tracks[2].volume * gain).toBeCloseTo(1, 9);
    expect(toDb(mergeVolume(gain))).toBeCloseTo(4 - toDb(0.99), 6);
    // Never past the loudest a track's volume goes.
    expect(mergeVolume(mergeGain(fromDb(20)))).toBe(MOST_VOLUME);
    expect(mergeVolume(1)).toBe(1);
  });
});

describe('mergedName', () => {
  it('joins a few names, and gives up past three', () => {
    expect(mergedName([{ name: 'Guitar' }, { name: 'Vocal' }])).toBe('Guitar + Vocal');
    expect(mergedName([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }])).toBe('Merged tracks');
  });
});

describe('the shared mix file format', () => {
  it('carries the old Lossless switch over to the format', () => {
    expect(parseMixFormat({ mixLossless: true })).toBe('lossless');
    expect(parseMixFormat({})).toBe('aac');
    expect(parseMixFormat({ mixFormat: 'wav', mixLossless: true })).toBe('wav');
    expect(parseMixFormat({ mixFormat: 'mp3' })).toBe('aac');
  });

  it('asks the engine for 24-bit WAV, not the stems 32-bit float one', () => {
    expect(mixExportFormat('wav')).toBe('wav24');
    expect(mixExportFormat('lossless')).toBe('lossless');
    expect(mixExportFormat('aac')).toBe('aac');
  });
});

describe('Real room', () => {
  it('is in a stem as mixed, ring and all, and not in one as recorded', () => {
    const s = songInARoom();
    const mixed = stemsPlan(s, ['v'], 'mix', {})!;
    expect(mixed.stems[0].schedule.map((c) => c.file)).toEqual(['audio/vox.m4a', 'rooms/stair-1.m4a']);
    expect(mixed.length).toBeCloseTo(13);
    const plain = stemsPlan(s, ['v'], 'dry', {})!;
    expect(plain.stems[0].schedule.map((c) => c.file)).toEqual(['audio/vox.m4a']);
    expect(plain.length).toBeCloseTo(10);
  });
});
