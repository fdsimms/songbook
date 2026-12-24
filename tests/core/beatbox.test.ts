import { describe, expect, it } from 'vitest';
import { bassValue } from '../../src/core/drums';
import {
  BEATBOX_RATE,
  addedLength,
  beatWithHeard,
  beatboxBarChoices,
  beatboxHits,
  beatboxLoop,
  beatboxPasses,
  chosenBeatboxPass,
  heardBars,
  soundOf,
  soundsIn,
  type BeatboxHit,
} from '../../src/core/beatbox';
import { OTHER_BARS, barsOf, newDrumTrack, withBars } from '../../src/core/drums';
import { addTrack, editSong, newSong, newTrack } from '../../src/core/song';
import type { DrumSound, KitSound, Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const RATE = BEATBOX_RATE;

/** A made-up beatbox: a thump for a kick, a hiss for a hat, something between for a snare. */
function sound(kind: DrumSound, rand: () => number): Float32Array {
  const decay = kind === 'kick' ? 0.08 : kind === 'snare' ? 0.06 : kind === 'hat' ? 0.02 : 0.12;
  const out = new Float32Array(Math.round(RATE * 0.25));
  let phase = 0, lp1 = 0, lp2 = 0, x1 = 0, x2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const env = Math.exp(-t / decay);
    const white = rand() * 2 - 1;
    let v: number;
    if (kind === 'kick') {
      phase += (2 * Math.PI * (50 + 70 * Math.exp(-t / 0.02))) / RATE;
      v = Math.sin(phase);
    } else if (kind === 'snare') {
      // Noise between about 250 Hz and 2 kHz.
      lp1 += (white - lp1) * (1 - Math.exp((-2 * Math.PI * 2000) / RATE));
      lp2 += (lp1 - lp2) * (1 - Math.exp((-2 * Math.PI * 250) / RATE));
      v = (lp1 - lp2) * 3;
    } else {
      // Noise with its lows taken out twice: mostly hiss.
      v = (white - 2 * x1 + x2) / 4;
      x2 = x1;
      x1 = white;
    }
    out[i] = 0.7 * env * v;
  }
  return out;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function recording(hits: { at: number; kind: DrumSound }[], seconds: number): Float32Array {
  const rand = seeded(7);
  const out = new Float32Array(Math.round(seconds * RATE));
  for (const h of hits) {
    const s = sound(h.kind, rand);
    const at = Math.round(h.at * RATE);
    for (let i = 0; i < s.length && at + i < out.length; i++) out[at + i] += s[i];
  }
  return out;
}

describe('hearing hits', () => {
  it('tells a kick, a snare, a hat and an open hat apart, and finds where each starts', () => {
    const played: { at: number; kind: DrumSound }[] = [
      { at: 0.5, kind: 'kick' },
      { at: 0.8, kind: 'hat' },
      { at: 1.1, kind: 'snare' },
      { at: 1.4, kind: 'openHat' },
      { at: 2.0, kind: 'kick' },
    ];
    const hits = beatboxHits(recording(played, 2.5), RATE);
    expect(hits.map((h) => h.sound)).toEqual(played.map((p) => p.kind));
    hits.forEach((h, i) => expect(Math.abs(h.at - played[i].at)).toBeLessThan(0.01));
  });

  it('hears nothing in silence', () => {
    expect(beatboxHits(new Float32Array(RATE), RATE)).toEqual([]);
  });

  it('decides from the shares of low and high, and how long a hiss rings', () => {
    expect(soundOf({ low: 0.6, high: 0.1 }, 0.05)).toBe('kick');
    expect(soundOf({ low: 0.1, high: 0.7 }, 0.05)).toBe('hat');
    expect(soundOf({ low: 0.1, high: 0.7 }, 0.3)).toBe('openHat');
    expect(soundOf({ low: 0.2, high: 0.2 }, 0.05)).toBe('snare');
  });
});

describe('putting hits on the grid', () => {
  // 120 bpm in 4/4: a bar is two seconds, a step an eighth of a second. One bar of count-in.
  const grid = { bar: 2, stepsPerBar: 16, bars: 2, origin: 2 };
  const hit = (at: number, sound: KitSound, peak = 0.5): BeatboxHit => ({ at, sound, peak });

  it('splits the recording into passes, each its bars of steps', () => {
    const hits = [
      hit(1.0, 'kick'), // the count-in
      hit(2 - 0.03, 'kick', 1), // a little early for the first beat: still pass 1
      hit(2.5, 'snare'),
      hit(4 + 0.5, 'hat'), // pass 1, bar 2
      hit(6 + 0.01, 'kick'), // pass 2
      hit(10.1, 'hat'), // pass 3, which stops short
    ];
    const passes = beatboxPasses({ hits, duration: 10.5, ...grid });
    expect(passes.map((p) => [p.pass, p.complete, p.hits])).toEqual([
      [1, true, 3],
      [2, true, 1],
      [3, false, 1],
    ]);
    expect(passes[0].bars).toEqual([{ kick: [2, ...Array(15).fill(0)], snare: [0, 0, 0, 0, 1, ...Array(11).fill(0)] }, { hat: [0, 0, 0, 0, 1, ...Array(11).fill(0)] }]);
    expect(passes[2].bars[0].hat?.[1]).toBe(1);
    expect(chosenBeatboxPass(passes)).toBe(1);
    expect(soundsIn(passes[0])).toEqual(['kick', 'snare', 'hat']);
  });

  it('keeps the louder of two hits on one step, and takes the most hits when no whole pass has any', () => {
    const passes = beatboxPasses({ hits: [hit(2.0, 'hat', 0.2), hit(2.04, 'hat', 0.9), hit(2.25, 'hat', 0.2)], duration: 4, ...grid });
    expect(passes[0].bars[0].hat?.slice(0, 3)).toEqual([2, 0, 1]);
    expect(chosenBeatboxPass(passes)).toBe(0);
    expect(chosenBeatboxPass([])).toBeNull();
  });

  it('leaves out the sounds not picked', () => {
    const [pass] = beatboxPasses({ hits: [hit(2, 'kick'), hit(2.25, 'hat')], duration: 6, ...grid });
    expect(heardBars(pass, ['hat'], 16)).toEqual([{ hat: [0, 0, 1, ...Array(13).fill(0)] }, {}]);
  });
});

describe('adding to a beat or replacing it', () => {
  const kick = { kick: [2, 0, 0, 0] };
  const hats = { hat: [1, 1, 1, 1] };
  const snare = { snare: [0, 0, 1, 0], kick: [1, 0, 0, 0] };

  it('makes the beat long enough for both to come round whole', () => {
    expect(addedLength(1, 2)).toBe(2);
    expect(addedLength(2, 3)).toBe(6);
    expect(addedLength(3, 4)).toBe(4);
    expect(addedLength(4, 4)).toBe(4);
  });

  it('adds the heard hits to every bar, keeping the hits there and the louder of two', () => {
    const beat = { steps: kick, swing: 0.2, fill: { tom: [1, 0, 0, 0] } };
    const added = beatWithHeard(beat, [hats, snare], 'add', 4);
    expect(barsOf(added)).toEqual([{ kick: [2, 0, 0, 0], hat: [1, 1, 1, 1] }, { kick: [2, 0, 0, 0], snare: [0, 0, 1, 0] }]);
    expect(added.swing).toBe(0.2);
    expect(added.fill).toEqual({ tom: [1, 0, 0, 0] });
  });

  it('replaces the bars with what was heard, keeping the fill and swing', () => {
    const beat = withBars({ steps: {}, swing: 0.1, fill: { tom: [1] } }, [kick, kick, kick]);
    expect(beatWithHeard(beat, [hats], 'replace', 4)).toEqual({ steps: hats, swing: 0.1, fill: { tom: [1] } });
    expect(beatWithHeard(beat, [], 'replace', 4)).toBe(beat);
  });
  it('keeps a roll and the 808 of the beat it adds to', () => {
    const beat = { steps: { hat: [0, 12], bass: [bassValue(2, false)] }, swing: 0 };
    const added = beatWithHeard(beat, [{ hat: [0, 2], snare: [1] }], 'add', 4);
    expect(added.steps.hat).toEqual([0, 12, 0, 0]);
    expect(added.steps.bass?.[0]).toBe(bassValue(2, false));
  });

});

describe('the loop beatboxed over', () => {
  function sectioned(): Song {
    let s = editSong(newSong('Beat', NOW), { bpm: 120, beatsPerBar: 4 }, NOW);
    s = addTrack(s, newDrumTrack(s, NOW), NOW);
    // A recording to 46 seconds: three bars of intro, ten of verse, then ten bars outside the parts.
    s = { ...s, tracks: [...s.tracks, { ...newTrack('Guitar', NOW), clips: [{ id: 'c', takeId: 'g', start: 0, offset: 0, length: 46 }] }] };
    return { ...s, sections: [{ id: 'i', name: 'Intro', start: 0, end: 6 }, { id: 'v', name: 'Verse', start: 6, end: 26 }] };
  }

  it('offers 1, 2, 4 and 8 bars as far as the part goes, and all of a short one', () => {
    const bars = (key: string) => beatboxBarChoices(sectioned(), key).map((c) => `${c.bars}${c.whole ? ' all' : ''}`);
    expect(bars('v')).toEqual(['1', '2', '4', '8']);
    expect(bars('i')).toEqual(['1', '2', '3 all']);
    // Eight bars of a ten-bar part is as far as a beat goes, not all of it.
    expect(bars(OTHER_BARS)).toEqual(['1', '2', '4', '8']);
    expect(beatboxBarChoices(sectioned(), 'nowhere')).toEqual([]);
  });

  it("goes round the part's first bars", () => {
    expect(beatboxLoop(sectioned(), 'v', 2, 'Verse')).toEqual({ id: 'v', name: 'Verse', start: 6, end: 10 });
    expect(beatboxLoop({ ...sectioned(), bpm: null }, 'v', 2, 'Verse')).toBeNull();
  });
});
