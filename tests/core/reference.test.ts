import { describe, expect, it } from 'vitest';
import {
  compareSummary,
  compareTrack,
  compareTracks,
  comparedSound,
  differenceLabel,
  linedUp,
  roughPitch,
  matchDb,
  matchLabel,
  measuredSound,
  referenceGain,
  spectrumDifferences,
  startComparing,
  type Comparing,
  type Sound,
} from '../../src/core/reference';
import { DEFAULT_EFFECTS, reverbSpaceOf } from '../../src/core/effects';
import { fromDb } from '../../src/core/loudness';
import { newSong } from '../../src/core/song';
import { NO_SONG_REVERB, nativeSongReverb } from '../../src/core/songReverb';
import { SPECTRUM_FREQS, type Spectrum } from '../../src/core/spectrum';
import { mixOf } from '../../src/core/timeline';
import type { Clip, Song, Take, Track } from '../../src/core/types';
import { NO_WHOLE_MIX, nativeWholeMix } from '../../src/core/wholeMix';

const NOW = new Date(2026, 11, 12, 12);

function take(id: string, extra: Partial<Take> = {}): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration: 30, recordedAt: NOW.toISOString(), starred: false, note: '', ...extra };
}
function clip(id: string, takeId: string): Clip {
  return { id, takeId, start: 0, offset: 0, length: 30 };
}
function track(id: string, clips: Clip[], extra: Partial<Track> = {}): Track {
  return { id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra };
}

const vocalEffects = { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true, ...reverbSpaceOf('hall') } };
const song: Song = {
  ...newSong('Porch Light', NOW),
  takes: [take('v'), take('g'), take('gh', { reference: true }), take('other', { reference: true })],
  tracks: [
    track('vocal', [clip('c1', 'v')], { effects: vocalEffects, songReverbSend: 0.3 }),
    track('guitar', [clip('c2', 'g')], { pan: -0.4 }),
    track('golden', [clip('c3', 'gh')], { reference: true, pan: 0.5, effects: vocalEffects, songReverbSend: 0.2 }),
    track('empty', [], { reference: true }),
  ],
};
const sound = (s: Song): Sound => ({ mix: mixOf(s, {}), songReverb: nativeSongReverb(s), wholeMix: nativeWholeMix(s, 'mix') });
const entry = (x: Sound, id: string) => x.mix.find((m) => m.trackId === id)!;

describe('which reference', () => {
  it('offers only reference tracks with something on them', () => {
    expect(compareTracks(song).map((t) => t.id)).toEqual(['golden']);
  });

  it('falls back to the first when the chosen one is gone, and to none without one', () => {
    expect(compareTrack(song, { trackId: 'gone' })?.id).toBe('golden');
    expect(compareTrack(song, { trackId: null })?.id).toBe('golden');
    expect(compareTrack({ tracks: song.tracks.filter((t) => !t.reference) }, { trackId: null })).toBeNull();
  });
});

describe('comparedSound', () => {
  const plain = sound(song);

  it('changes nothing when not comparing, or with nothing to compare with', () => {
    expect(comparedSound(song, plain, null)).toBe(plain);
    const originalOnly = { ...song, tracks: song.tracks.filter((t) => !t.reference) };
    const s = sound(originalOnly);
    expect(comparedSound(originalOnly, s, startComparing('reference'))).toBe(s);
  });

  it('silences the references while the mix is heard, and leaves the rest as it is', () => {
    const heard = comparedSound(song, plain, startComparing('mix'));
    expect(entry(heard, 'golden').gain).toBe(0);
    expect(entry(heard, 'empty').gain).toBe(0);
    expect(entry(heard, 'vocal')).toEqual(entry(plain, 'vocal'));
    expect(heard.songReverb).toEqual(plain.songReverb);
    expect(heard.wholeMix).toEqual(plain.wholeMix);
  });

  it('plays the reference as it is while it is heard: alone, flat, without the song reverb or whole mix', () => {
    const heard = comparedSound(song, plain, startComparing('reference'));
    expect(entry(heard, 'vocal').gain).toBe(0);
    expect(entry(heard, 'vocal').send).toBe(0);
    expect(entry(heard, 'guitar').gain).toBe(0);
    const ref = entry(heard, 'golden');
    expect(ref.gain).toBe(1);
    expect(ref.pan).toBe(0);
    expect(ref.send).toBe(0);
    expect(ref.reverbOn).toBe(false);
    expect(heard.songReverb).toEqual(NO_SONG_REVERB);
    expect(heard.wholeMix).toEqual(NO_WHOLE_MIX);
  });

  it('turns the reference to the measured match only while Same loudness is on', () => {
    const c: Comparing = { ...startComparing('reference'), matchDb: -7.5 };
    expect(entry(comparedSound(song, plain, c), 'golden').gain).toBeCloseTo(fromDb(-7.5));
    expect(entry(comparedSound(song, plain, { ...c, sameLoudness: false }), 'golden').gain).toBe(1);
    expect(referenceGain({ sameLoudness: true, matchDb: null })).toBe(1);
  });

  it('measures each as it is heard, the reference at its own level', () => {
    const ref = measuredSound(song, plain, 'golden', 'reference');
    expect(entry(ref, 'golden').gain).toBe(1);
    expect(entry(ref, 'vocal').gain).toBe(0);
    const mix = measuredSound(song, plain, 'golden', 'mix');
    expect(entry(mix, 'golden').gain).toBe(0);
    expect(entry(mix, 'vocal').gain).toBe(1);
  });
});

describe('matching loudness', () => {
  it('turns the reference by the difference, to the half dB', () => {
    expect(matchDb(-16, -8.4)).toBe(-7.5);
    expect(matchDb(-14, -17)).toBe(3);
  });

  it('stays within a track volume range, and gives nothing for silence', () => {
    expect(matchDb(-70, -5)).toBe(-60);
    expect(matchDb(-5, -40)).toBe(12);
    expect(matchDb(-Infinity, -8)).toBeNull();
    expect(matchDb(-14, -Infinity)).toBeNull();
  });

  it('says what it did', () => {
    expect(matchLabel(-7.5)).toBe('The reference is turned down 7.5 dB to match your mix.');
    expect(matchLabel(3)).toBe('The reference is turned up 3 dB to match your mix.');
    expect(matchLabel(0)).toBe('The reference is already as loud as your mix.');
  });
});

describe('spectrumDifferences', () => {
  const shape = (f: number) => -20 - 6 * Math.log2(Math.max(f, 60) / 60);
  const bump = (f: number, at: number, db: number) => db * Math.exp(-Math.pow(Math.log2(f / at) / 0.5, 2));
  const of = (fn: (f: number) => number): Spectrum => SPECTRUM_FREQS.map(fn);

  it('finds nothing when the balance is the same, however loud either is', () => {
    const ref = of(shape);
    expect(spectrumDifferences(of((f) => shape(f) + 10), ref)).toEqual([]);
  });

  it('names where the mix has more, and where it has less at the top', () => {
    const ref = of((f) => shape(f) + (f > 8000 ? 6 : 0));
    const mix = of((f) => shape(f) + bump(f, 300, 8));
    const found = spectrumDifferences(mix, ref);
    const labels = found.map(differenceLabel);
    expect(labels).toHaveLength(2);
    expect(labels.find((l) => l.startsWith('Less'))).toMatch(/^Less above [5-8](\.5)? kHz$/);
    expect(labels).toContain('More around 300 Hz');
    const more = found.find((d) => d.more)!;
    expect(more.at).toBeGreaterThan(250);
    expect(more.at).toBeLessThan(360);
    expect(more.by).toBeGreaterThanOrEqual(5);
  });

  it('says below for a difference at the bottom', () => {
    const ref = of((f) => shape(f) + (f < 80 ? 8 : 0));
    const [d] = spectrumDifferences(of(shape), ref);
    expect(d.more).toBe(false);
    expect(d.low).toBe(true);
    expect(differenceLabel(d)).toMatch(/^Less below /);
  });

  it('gives at most the number asked for, biggest first', () => {
    const ref = of(shape);
    const mix = of((f) => shape(f) + bump(f, 200, 4) + bump(f, 1000, 9) + bump(f, 4000, -6));
    const found = spectrumDifferences(mix, ref, 2);
    expect(found).toHaveLength(2);
    expect(found[0].at).toBeGreaterThan(800);
    expect(found[0].at).toBeLessThan(1300);
  });

  it('needs most of both to have been heard', () => {
    const ref = of(shape);
    const sparse: Spectrum = SPECTRUM_FREQS.map((f, i) => (i % 3 === 0 ? shape(f) + 9 : null));
    expect(spectrumDifferences(sparse, ref)).toEqual([]);
  });
});

describe('linedUp', () => {
  it('moves the reference onto the mix by the median difference', () => {
    const ref: Spectrum = SPECTRUM_FREQS.map(() => -30);
    const mix: Spectrum = SPECTRUM_FREQS.map((f) => (f > 5000 ? -10 : -20));
    expect(linedUp(mix, ref)[40]).toBe(-20);
  });

  it('leaves it when too little was heard', () => {
    const ref: Spectrum = SPECTRUM_FREQS.map(() => -30);
    const mix: Spectrum = SPECTRUM_FREQS.map(() => null);
    expect(linedUp(mix, ref)).toBe(ref);
  });
});

describe('roughPitch', () => {
  it('rounds for a sentence', () => {
    expect(roughPitch(71.3)).toBe(70);
    expect(roughPitch(302.4)).toBe(300);
    expect(roughPitch(8613)).toBe(8500);
    expect(roughPitch(12190)).toBe(12000);
  });
});

describe('compareSummary', () => {
  it('names the reference compared with, or says there is none', () => {
    expect(compareSummary(song, null)).toBe(`With ${song.tracks[2].name}`);
    expect(compareSummary({ tracks: song.tracks.filter((t) => !t.reference) }, null)).toBe('No reference yet');
  });
});
