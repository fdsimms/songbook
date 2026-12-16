import { describe, expect, it } from 'vitest';
import { addHeard, applyFix, fixDone, fixLabel, MONO_NARROW, undoFix, withCut, checkMix, checkReads, clippedPlaces, crowdLevels, flaggedLabel, leanDb, mixCheckKey, monoLossDb, nothingHeard, type Heard, type MixCheckInput, type TrackHeard } from '../../src/core/mixCheck';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { EQ_MOST_BANDS } from '../../src/core/eq';
import { effectsOf } from '../../src/core/effects';
import { wholeMixOf } from '../../src/core/wholeMix';
import { spectrumDb } from '../../src/core/spectrum';
import type { Song, Track } from '../../src/core/types';

const RATE = 44100;
const N = RATE; // a second of each

/** A repeatable random number from -1 to 1. */
function noise(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 0xffffffff) * 2 - 1;
  };
}

/** Sines from `low` to `high` Hz, a semitone apart, at random phases: a sound strongest across that stretch. */
function band(low: number, high: number, level = 0.05, seed = 1): Float32Array {
  const rand = noise(seed);
  const out = new Float32Array(N);
  for (let f = low; f <= high; f *= Math.pow(2, 1 / 12)) {
    const phase = rand() * Math.PI;
    for (let i = 0; i < N; i++) out[i] += level * Math.sin((2 * Math.PI * f * i) / RATE + phase);
  }
  return out;
}

function white(level: number, seed = 7): Float32Array {
  const rand = noise(seed);
  return Float32Array.from({ length: N }, () => level * rand());
}

const add = (...xs: Float32Array[]) => Float32Array.from({ length: N }, (_, i) => xs.reduce((s, x) => s + x[i], 0));

function stereo(left: Float32Array, right: Float32Array): Float32Array {
  const out = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    out[2 * i] = left[i];
    out[2 * i + 1] = right[i];
  }
  return out;
}

const heardMono = (x: Float32Array): Heard => addHeard(nothingHeard(RATE), x, 1);
const heardStereo = (l: Float32Array, r: Float32Array): Heard => addHeard(nothingHeard(RATE), stereo(l, r), 2);

const track = (id: string, name: string, over: Partial<Track> = {}): Track => ({ id, name, volume: 1, pan: 0, muted: false, solo: false, clips: [], ...over });

const quietMix = (): Heard => heardStereo(white(0.01, 3), white(0.01, 4));

function input(over: Partial<MixCheckInput>): MixCheckInput {
  return { tracks: [], mix: quietMix(), clipped: [], loudness: 'streaming', limitedDb: 0, ...over };
}

const result = (inp: MixCheckInput, kind: string) => checkMix(inp).find((r) => r.kind === kind)!;

describe('what was heard', () => {
  it('loses nothing in mono for a part in the middle, and 3 dB for one all the way to one side', () => {
    const x = white(0.2);
    expect(monoLossDb(heardMono(x))).toBeCloseTo(0, 5);
    expect(monoLossDb(heardStereo(x, new Float32Array(N)))).toBeCloseTo(3.01, 1);
  });
  it('loses a lot in mono when the sides cancel', () => {
    const x = white(0.2);
    expect(monoLossDb(heardStereo(x, x.map((v) => -v * 0.9)))).toBeGreaterThan(15);
  });
  it('says which side is louder', () => {
    const x = white(0.2);
    expect(leanDb(heardStereo(x, x.map((v) => v / 2)))).toBeCloseTo(6.02, 1);
    expect(leanDb(heardStereo(x.map((v) => v / 2), x))).toBeCloseTo(-6.02, 1);
    expect(leanDb(nothingHeard(RATE))).toBe(0);
  });
  it('reads pitches a sound is strongest at, tilted so an even sound reads flat', () => {
    const lv = crowdLevels(spectrumDb(heardMono(band(300, 500)).spectrum)!);
    const best = lv.indexOf(Math.max(...lv.map((v) => v ?? -Infinity)));
    expect(best).toBeGreaterThan(0);
    expect(lv[best]! - lv[lv.length - 1]!).toBeGreaterThan(20);
  });
});

describe('crowding', () => {
  it('flags two tracks strongest at the same pitches, and cuts the one that is less about them', () => {
    const guitar = track('g', 'Guitar');
    const vocal = track('v', 'Vocal');
    const r = result(
      input({
        tracks: [
          // The guitar is strong from 300 to 500 Hz and up at 2 kHz too; the vocal is only about 300 to 500 Hz.
          { track: guitar, heard: heardMono(add(band(300, 500, 0.05, 1), band(1800, 2400, 0.05, 5))) },
          { track: vocal, heard: heardMono(band(300, 500, 0.05, 2)) },
        ],
      }),
      'crowding',
    );
    expect(r.flagged).toBe(true);
    expect(r.text).toMatch(/^Guitar and Vocal crowd each other\. Both are strongest from \d+ Hz to \d+ Hz/);
    expect(r.fix).toMatchObject({ kind: 'cut', trackId: 'g', band: { kind: 'bell', db: -3 } });
    const at = (r.fix as { band: { at: number } }).band.at;
    expect(at).toBeGreaterThan(280);
    expect(at).toBeLessThan(560);
  });
  it('passes tracks strongest at different pitches', () => {
    const r = result(
      input({
        tracks: [
          { track: track('b', 'Bass'), heard: heardMono(band(130, 200)) },
          { track: track('h', 'Hats'), heard: heardMono(band(3000, 4800)) },
        ],
      }),
      'crowding',
    );
    expect(r).toMatchObject({ flagged: false, text: 'No two tracks are strongest at the same pitches.', fix: null });
  });
  it('passes when the track to cut has no room for another band', () => {
    const full = { ...DEFAULT_EFFECTS, eq: { ...DEFAULT_EFFECTS.eq, bands: Array.from({ length: EQ_MOST_BANDS }, () => ({ kind: 'bell' as const, on: true, at: 5000, db: 0, width: 1 })) } };
    const r = result(
      input({
        tracks: [
          { track: track('g', 'Guitar', { effects: full }), heard: heardMono(add(band(300, 500, 0.05, 1), band(1800, 2400, 0.05, 5))) },
          { track: track('v', 'Vocal'), heard: heardMono(band(300, 500, 0.05, 2)) },
        ],
      }),
      'crowding',
    );
    expect(r).toMatchObject({ flagged: false, fix: null });
  });
});

describe('ringing', () => {
  const ringing: TrackHeard = { track: track('v', 'Vocal'), heard: heardMono(add(white(0.05), band(2500, 2500, 0.3))) };
  it('flags a pitch standing out and offers the EQ cut for it', () => {
    const r = result(input({ tracks: [ringing] }), 'ringing');
    expect(r.flagged).toBe(true);
    expect(r.text).toMatch(/^Vocal rings at 2\.\d+ kHz\. One pitch stands \d+ dB above the ones around it\.( The cut takes off 9 dB, so it may still stand out\.)?$/);
    expect(r.fix).toMatchObject({ kind: 'cut', trackId: 'v', band: { kind: 'bell', width: 0.25 } });
    expect((r.fix as { label: string }).label).toMatch(/^Cut Vocal at 2\.\d+ kHz$/);
  });
  it('passes when the EQ already cuts there', () => {
    const effects = { ...DEFAULT_EFFECTS, eq: { on: true, lowCut: true, bands: [{ kind: 'bell' as const, on: true, at: 2500, db: -6, width: 0.25 }] } };
    const r = result(input({ tracks: [{ ...ringing, track: { ...ringing.track, effects } }] }), 'ringing');
    expect(r).toMatchObject({ flagged: false, text: 'No track rings at one pitch.' });
  });
});

describe('ringing past the most narrow cuts', () => {
  it('passes when the EQ already holds three, so no more notches are offered', () => {
    const bands = [240, 600, 4000].map((at) => ({ kind: 'bell' as const, on: true, at, db: -9, width: 0.25 }));
    const effects = { ...DEFAULT_EFFECTS, eq: { on: true, lowCut: true, bands } };
    const t: TrackHeard = { track: { ...track('v', 'Vocal'), effects }, heard: heardMono(add(white(0.05), band(2500, 2500, 0.3))) };
    expect(result(input({ tracks: [t] }), 'ringing').flagged).toBe(false);
  });
});

describe('ringing deeper than the cut', () => {
  it('says so when the cut takes off less than the pitch stands out', () => {
    const r = result(input({ tracks: [{ track: track('v', 'Vocal'), heard: heardMono(add(white(0.05), band(2500, 2500, 0.3))) }] }), 'ringing');
    expect(r.text).toMatch(/ The cut takes off 9 dB, so it may still stand out\.$/);
  });
});

describe('several ringing tracks', () => {
  const heardOf = (hz: number) => heardMono(add(white(0.05), band(hz, hz, 0.3)));
  it('lists each, worst first, and offers one fix that cuts them all', () => {
    const r = result(input({ tracks: [{ track: track('v', 'Vocal'), heard: heardOf(2500) }, { track: track('g', 'Guitar'), heard: heardOf(1200) }] }), 'ringing');
    expect(r.text).toBe('2 tracks ring at one pitch.');
    expect(r.items).toHaveLength(2);
    expect(r.fix).toMatchObject({ kind: 'cuts', label: 'Cut all 2 tracks' });
    const cuts = (r.fix as { cuts: { trackId: string }[] }).cuts;
    expect(cuts.map((c) => c.trackId).sort()).toEqual(['g', 'v']);
    expect(r.items!.every((i) => i.fix?.kind === 'cut')).toBe(true);
  });
  it('keeps the single form for one track', () => {
    const r = result(input({ tracks: [{ track: track('v', 'Vocal'), heard: heardOf(2500) }, { track: track('g', 'Guitar'), heard: heardMono(white(0.05)) }] }), 'ringing');
    expect(r.items).toBeUndefined();
    expect(r.fix?.kind).toBe('cut');
  });
});

describe('ringing with a full EQ', () => {
  it('passes when the track has no band left for a cut', () => {
    const bands = Array.from({ length: EQ_MOST_BANDS }, (_, i) => ({ kind: 'bell' as const, on: true, at: 100 * (i + 1), db: -3, width: 1 }));
    const effects = { ...DEFAULT_EFFECTS, eq: { on: true, lowCut: true, bands } };
    const t: TrackHeard = { track: { ...track('v', 'Vocal'), effects }, heard: heardMono(add(white(0.05), band(2500, 2500, 0.3))) };
    expect(result(input({ tracks: [t] }), 'ringing').flagged).toBe(false);
  });
});

describe('mono', () => {
  it('flags the track that loses most when the sides play as one', () => {
    const x = white(0.2);
    const r = result(
      input({
        tracks: [
          { track: track('p', 'Piano'), heard: heardStereo(x, new Float32Array(N)) },
          { track: track('s', 'Synth'), heard: heardStereo(x, x.map((v) => -v * 0.8)) },
        ],
      }),
      'mono',
    );
    expect(r.flagged).toBe(true);
    expect(r.text).toMatch(/^Synth thins out in mono\. It's \d+ dB quieter when left and right play as one, as on a phone speaker\.$/);
    expect(r.fix).toEqual({ kind: 'width', trackId: 's', label: 'Narrow Synth' });
  });
  it('passes a track panned to one side', () => {
    const x = white(0.2);
    expect(result(input({ tracks: [{ track: track('p', 'Piano'), heard: heardStereo(x, new Float32Array(N)) }] }), 'mono').flagged).toBe(false);
  });
  it('flags the whole mix thinning out, with narrowing it to fix it', () => {
    const x = white(0.2);
    const r = result(input({ mix: heardStereo(x, x.map((v) => -v * 0.5)) }), 'mono');
    expect(r.fix).toEqual({ kind: 'mixWidth', label: 'Narrow the whole mix' });
  });
});

describe('clipping', () => {
  it('names the track that clipped most and counts the rest', () => {
    const r = result(input({ clipped: [{ track: track('g', 'Guitar'), places: 1 }, { track: track('v', 'Vocal'), places: 3 }, { track: track('d', 'Drums'), places: 0 }] }), 'clipping');
    expect(r.flagged).toBe(true);
    expect(r.text).toBe("Vocal's recording clipped in 3 places. Turning it down won't undo that: record that part again a little quieter. The Takes tab marks where. 1 more track clipped too.");
    expect(r.fix).toBeNull();
  });
  it('passes when nothing went over', () => {
    expect(result(input({ clipped: [{ track: track('g', 'Guitar'), places: 0 }] }), 'clipping').text).toBe('No recording clipped.');
  });
});

describe('clippedPlaces', () => {
  it('counts places only in the part of a take a clip plays', () => {
    // A value a second: loud at 2 s and 10 s.
    const peaks = new Map([['k', [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0]]]);
    expect(clippedPlaces([{ takeId: 'k', offset: 0, length: 5 }], peaks, 1)).toBe(1);
    expect(clippedPlaces([{ takeId: 'k', offset: 0, length: 12 }], peaks, 1)).toBe(2);
    expect(clippedPlaces([{ takeId: 'k', offset: 3, length: 5 }], peaks, 1)).toBe(0);
    expect(clippedPlaces([{ takeId: 'gone', offset: 0, length: 12 }], peaks, 1)).toBe(0);
  });
});

describe('checkReads', () => {
  it('spreads short pieces through the render', () => {
    const reads = checkReads(100);
    expect(reads.length).toBe(40);
    expect(reads[0].from).toBeGreaterThan(0);
    expect(reads[reads.length - 1].from + reads[reads.length - 1].length).toBeLessThanOrEqual(100);
    expect(checkReads(0)).toEqual([]);
  });
});

describe('left and right', () => {
  it('flags a mix leaning to one side and names the track that puts the most there', () => {
    const x = white(0.2);
    const r = result(
      input({
        mix: heardStereo(x, x.map((v) => v / 2)),
        tracks: [
          { track: track('g', 'Guitar'), heard: heardStereo(x, new Float32Array(N)) },
          { track: track('v', 'Vocal'), heard: heardMono(x.map((v) => v / 2)) },
        ],
      }),
      'balance',
    );
    expect(r.text).toBe('The mix leans left. The left side is 6.0 dB louder over the song. Guitar puts the most there.');
    expect(r.fix).toEqual({ kind: 'pan', trackId: 'g', label: "Adjust Guitar's pan" });
  });
  it('passes a mix within 2 dB', () => {
    expect(result(input({}), 'balance')).toMatchObject({ flagged: false, text: 'Left and right are in balance.' });
  });
});

describe('loudness', () => {
  it('flags the limiter working hard', () => {
    const r = result(input({ limitedDb: 6.2 }), 'loudness');
    expect(r.text).toBe('Share mix at -14 LUFS has to turn the loudest moments down by up to 6 dB, which can sound squashed. Turning on Glue in Whole mix evens the mix out first.');
    expect(r.fix).toEqual({ kind: 'glue', label: 'Turn on Glue' });
  });
  it('passes a little limiting, none, and a mix kept as it is', () => {
    expect(result(input({ limitedDb: 1.52 }), 'loudness').text).toBe('Share mix at -14 LUFS takes off 1.5 dB at most.');
    expect(result(input({ limitedDb: null }), 'loudness').text).toBe("Share mix at -14 LUFS doesn't need to hold anything down.");
    expect(result(input({ loudness: 'asis', limitedDb: 9 }), 'loudness').flagged).toBe(false);
  });
});

describe('the list', () => {
  it('always has the six checks in order, and counts what to look at', () => {
    const all = checkMix(input({ limitedDb: 6 }));
    expect(all.map((r) => r.name)).toEqual(['Tracks crowding each other', 'Ringing', 'Mono', 'Clipping', 'Left and right', 'Loudness']);
    expect(flaggedLabel(all)).toBe('1 to look at');
    expect(flaggedLabel(checkMix(input({})))).toBe('Nothing to look at');
  });
});

describe('withCut', () => {
  it("adds the band to the track's EQ and turns the EQ on", () => {
    const band = { kind: 'bell' as const, on: true, at: 350, db: -3, width: 1 };
    const e = withCut(track('g', 'Guitar'), band);
    expect(e.eq.on).toBe(true);
    expect(e.eq.bands[e.eq.bands.length - 1]).toEqual(band);
    expect(e.eq.bands.length).toBe(DEFAULT_EFFECTS.eq.bands.length + 1);
  });
});

describe('mixCheckKey', () => {
  const song = { id: 's', title: 'Porch Light', tracks: [track('g', 'Guitar')], lyrics: [] } as unknown as Song;
  it('changes with the mix and the clips, not with the lyrics', () => {
    const key = mixCheckKey(song);
    expect(mixCheckKey({ ...song, lyrics: [{ id: 'l' }] } as unknown as Song)).toBe(key);
    expect(mixCheckKey({ ...song, tracks: [track('g', 'Guitar', { volume: 0.5 })] })).not.toBe(key);
    expect(mixCheckKey({ ...song, tracks: [track('g', 'Guitar', { clips: [{ id: 'c', takeId: 't', start: 0, offset: 0, length: 1 }] })] })).not.toBe(key);
  });
});

describe('fixes made in the panel', () => {
  const two = { id: 's', title: 'Porch Light', tracks: [track('g', 'Guitar'), track('v', 'Vocal')], lyrics: [] } as unknown as Song;
  const band = { kind: 'bell' as const, on: true, at: 1360, db: -6, width: 0.25 };
  const eqOf = (s: Song, id: string) => effectsOf(s.tracks.find((t) => t.id === id)!).eq;

  it('a cut adds the band and turns the EQ on, and undo puts the track back as it was', () => {
    const fix = { kind: 'cut' as const, trackId: 'g', band, label: 'Cut Guitar at 1.36 kHz' };
    const cut = applyFix(two, fix);
    expect(eqOf(cut, 'g').on).toBe(true);
    expect(eqOf(cut, 'g').bands).toHaveLength(effectsOf(two.tracks[0]).eq.bands.length + 1);
    expect(eqOf(undoFix(two, fix)(cut), 'g')).toEqual(effectsOf(two.tracks[0]).eq);
  });
  it('cutting every track is one change, and undo puts them all back', () => {
    const fix = { kind: 'cuts' as const, cuts: [{ trackId: 'g', band }, { trackId: 'v', band }], label: 'Cut all 2 tracks' };
    const cut = applyFix(two, fix);
    expect(eqOf(cut, 'g').bands).toHaveLength(eqOf(two, 'g').bands.length + 1);
    expect(eqOf(cut, 'v').bands).toHaveLength(eqOf(two, 'v').bands.length + 1);
    const back = undoFix(two, fix)(cut);
    expect([eqOf(back, 'g'), eqOf(back, 'v')]).toEqual([eqOf(two, 'g'), eqOf(two, 'v')]);
  });
  it("undo leaves a change made since alone", () => {
    const fix = { kind: 'cut' as const, trackId: 'g', band, label: 'x' };
    const later = { ...applyFix(two, fix), title: 'Porch Light 2' };
    expect(undoFix(two, fix)(later).title).toBe('Porch Light 2');
  });
  it('narrowing a track turns its width on at half way, and undo turns it off', () => {
    const fix = { kind: 'width' as const, trackId: 'g', label: 'Narrow Guitar' };
    const narrow = applyFix(two, fix);
    expect(effectsOf(narrow.tracks[0]).width).toMatchObject({ on: true, amount: MONO_NARROW });
    expect(effectsOf(undoFix(two, fix)(narrow).tracks[0]).width).toEqual(effectsOf(two.tracks[0]).width);
  });
  it('Glue and the whole mix width turn on, and undo puts each back', () => {
    const glue = { kind: 'glue' as const, label: 'Turn on Glue' };
    const on = applyFix(two, glue);
    expect(wholeMixOf(on).glue.on).toBe(true);
    expect(wholeMixOf(undoFix(two, glue)(on)).glue).toEqual(wholeMixOf(two).glue);
    const width = { kind: 'mixWidth' as const, label: 'Narrow the whole mix' };
    const narrow = applyFix(two, width);
    expect(wholeMixOf(narrow).width).toMatchObject({ on: true, amount: MONO_NARROW });
    expect(wholeMixOf(undoFix(two, width)(narrow)).width).toEqual(wholeMixOf(two).width);
  });
  it('a pan and opening a track change nothing', () => {
    expect(applyFix(two, { kind: 'pan', trackId: 'g', label: 'x' })).toBe(two);
    expect(applyFix(two, { kind: 'track', trackId: 'g', label: 'x' })).toBe(two);
  });
  it('does not cut a track twice at the same pitch', () => {
    const fix = { kind: 'cut' as const, trackId: 'g', band, label: 'x' };
    const once = applyFix(two, fix);
    expect(eqOf(applyFix(once, { kind: 'cuts', cuts: [{ trackId: 'g', band }, { trackId: 'v', band }], label: 'y' }), 'g').bands).toHaveLength(eqOf(once, 'g').bands.length);
  });
  it('a fix leaves the check describing the mix as it is: the key does not depend on when it was made', () => {
    const fix = { kind: 'cut' as const, trackId: 'g', band, label: 'x' };
    expect(mixCheckKey(applyFix(two, fix))).toBe(mixCheckKey(applyFix(two, fix)));
    expect(mixCheckKey(applyFix(two, fix))).not.toBe(mixCheckKey(two));
  });
  it('says what a cut did', () => {
    expect(fixDone({ kind: 'cut', trackId: 'g', band, label: 'x' }, two)).toBe("Cut added to Guitar's EQ at 1.36 kHz.");
    expect(fixDone({ kind: 'cuts', cuts: [{ trackId: 'g', band }, { trackId: 'v', band }], label: 'x' }, two)).toBe('Cuts added to 2 tracks.');
    expect(fixDone({ kind: 'glue', label: 'x' }, two)).toBeNull();
  });
  it('says Adjust Glue when it is already on', () => {
    const glue = { kind: 'glue' as const, label: 'Turn on Glue' };
    expect(fixLabel(glue, two)).toBe('Turn on Glue');
    expect(fixLabel(glue, applyFix(two, glue))).toBe('Adjust Glue');
  });
});
