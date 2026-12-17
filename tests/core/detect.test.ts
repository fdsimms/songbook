import { describe, expect, it } from 'vitest';
import { DETECT_RATE, NO_KEY, NO_TEMPO, TOO_QUIET, TOO_SHORT, detectKey, detectTempo, detectableTakes, firstStrongBeat, guessed, otherTempos, rankKeys, songTimeOfTake } from '../../src/core/detect';

const RATE = DETECT_RATE;

/** A short decaying thump at every beat of `bpm`, over `seconds`. */
function clicks(bpm: number, seconds: number, offset = 0.2): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  const gap = (60 / bpm) * RATE;
  for (let at = offset * RATE; at < out.length; at += gap) {
    const start = Math.round(at);
    for (let i = 0; i < 1500 && start + i < out.length; i++) out[start + i] += 0.6 * Math.exp(-i / 300) * Math.sin(i * 0.3);
  }
  return out;
}

/** Each chord (MIDI notes) held for `each` seconds, one after another, for `seconds`. */
function chords(progression: number[][], each: number, seconds: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) {
    const chord = progression[Math.floor(i / (each * RATE)) % progression.length];
    let v = 0;
    for (const note of chord) {
      const hz = 440 * Math.pow(2, (note - 69) / 12);
      v += Math.sin((2 * Math.PI * hz * i) / RATE) + 0.4 * Math.sin((4 * Math.PI * hz * i) / RATE);
    }
    out[i] = (0.2 * v) / chord.length;
  }
  return out;
}

const triad = (root: number, minor: boolean) => [root, root + (minor ? 3 : 4), root + 7];

describe('detectTempo', () => {
  it.each([70, 92, 100, 120, 140])('finds %i BPM from steady clicks', (bpm) => {
    const r = detectTempo(clicks(bpm, 24), RATE);
    expect(guessed(r)).toBe(true);
    if (guessed(r)) expect(Math.abs(r.bpm - bpm)).toBeLessThanOrEqual(1);
  });

  it('is sure of a clean, steady pulse', () => {
    const r = detectTempo(clicks(100, 24), RATE);
    expect(guessed(r) && r.sure).toBe('sure');
  });

  it('reads a pulse at an offset the same', () => {
    const r = detectTempo(clicks(96, 24, 0.55), RATE);
    expect(guessed(r) && Math.abs(r.bpm - 96)).toBeLessThanOrEqual(1);
  });

  it('refuses a take too short to show a tempo', () => {
    expect(detectTempo(clicks(100, 3), RATE)).toEqual({ reason: TOO_SHORT });
  });

  it('refuses silence', () => {
    expect(detectTempo(new Float32Array(RATE * 10), RATE)).toEqual({ reason: TOO_QUIET });
  });

  it('refuses a held note with no beat in it', () => {
    expect(detectTempo(chords([[57]], 100, 12), RATE)).toEqual({ reason: NO_TEMPO });
  });
});

describe('detectKey', () => {
  it('finds C major from C, F, G and C', () => {
    const r = detectKey(chords([triad(48, false), triad(53, false), triad(55, false), triad(48, false)], 1, 16), RATE);
    expect(guessed(r) && r.key).toBe('C');
  });

  it('finds A minor from Am, Dm, E and Am', () => {
    const r = detectKey(chords([triad(57, true), triad(50, true), triad(52, false), triad(57, true)], 1, 16), RATE);
    expect(guessed(r) && r.key).toBe('Am');
  });

  it('finds a key with flats, written as the Key field writes it', () => {
    // Bb major: Bb, Eb, F, Bb.
    const r = detectKey(chords([triad(46, false), triad(51, false), triad(53, false), triad(46, false)], 1, 16), RATE);
    expect(guessed(r) && r.key).toBe('Bb');
  });

  it('names the relative key when the two are close', () => {
    // Am and C share every note, so a loop of C and Am alone could be either.
    const r = detectKey(chords([triad(48, false), triad(57, true)], 1, 16), RATE);
    expect(guessed(r)).toBe(true);
    if (guessed(r)) expect([r.key, r.alsoCouldBe].sort()).toEqual(['Am', 'C']);
  });

  it('refuses a take too short, and silence', () => {
    expect(detectKey(chords([triad(48, false)], 1, 3), RATE)).toEqual({ reason: TOO_SHORT });
    expect(detectKey(new Float32Array(RATE * 10), RATE)).toEqual({ reason: TOO_QUIET });
  });

  it('refuses a take with no pitch in it', () => {
    let seed = 1;
    const noise = new Float32Array(RATE * 8).map(() => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647 - 0.5) * 0.4;
    });
    const r = detectKey(noise, RATE);
    expect(!guessed(r) || r.sure === 'maybe').toBe(true);
    if (!guessed(r)) expect(r.reason).toBe(NO_KEY);
  });
});

describe('rankKeys', () => {
  it('puts the best fit first', () => {
    const cMajorScale = [1, 0, 0.6, 0, 0.8, 0.7, 0, 0.9, 0, 0.7, 0, 0.5];
    expect(rankKeys(cMajorScale)[0].key).toBe('C');
  });
});

describe('detectableTakes', () => {
  const take = (id: string, recordedAt: string, extra: object = {}) => ({ id, file: `${id}.m4a`, name: id, duration: 5, recordedAt, starred: false, note: '', ...extra });

  it('lists every recording, newest first, with no cap', () => {
    const takes = Array.from({ length: 9 }, (_, i) => take(`t${i}`, `2026-12-0${i + 1}T10:00`));
    expect(detectableTakes({ takes }).map((t) => t.id)).toEqual(['t8', 't7', 't6', 't5', 't4', 't3', 't2', 't1', 't0']);
  });

  it('leaves out references, made takes and empty ones', () => {
    const takes = [take('a', '2026-12-01T10:00'), take('ref', '2026-12-02T10:00', { reference: true }), take('made', '2026-12-03T10:00', { made: true }), take('empty', '2026-12-04T10:00', { duration: 0 })];
    expect(detectableTakes({ takes }).map((t) => t.id)).toEqual(['a']);
  });
});

describe('otherTempos', () => {
  it('offers half and double time', () => {
    expect(otherTempos(120)).toEqual([
      { bpm: 60, label: 'Half time' },
      { bpm: 240, label: 'Double time' },
    ]);
    expect(otherTempos(95)).toEqual([
      { bpm: 48, label: 'Half time' },
      { bpm: 190, label: 'Double time' },
    ]);
  });

  it('leaves out one a song can’t have', () => {
    expect(otherTempos(170).map((t) => t.label)).toEqual(['Half time']);
    expect(otherTempos(30).map((t) => t.label)).toEqual(['Double time']);
  });
});

describe('the first strong beat', () => {
  it.each([0.2, 0.55, 1.37])('is where the first click of a steady pulse lands (%s s)', (offset) => {
    const r = detectTempo(clicks(100, 24, offset), RATE);
    expect(guessed(r) && r.firstBeat !== undefined).toBe(true);
    if (guessed(r)) expect(Math.abs(r.firstBeat! - offset)).toBeLessThanOrEqual(0.03);
  });

  it('passes over a quiet tap before the playing starts', () => {
    const s = clicks(100, 24, 1.2);
    // A soft tap at 0.3 s, a tenth as loud.
    const at = Math.round(0.3 * RATE);
    for (let i = 0; i < 1500; i++) s[at + i] += 0.06 * Math.exp(-i / 300) * Math.sin(i * 0.3);
    const r = detectTempo(s, RATE);
    if (guessed(r)) expect(Math.abs(r.firstBeat! - 1.2)).toBeLessThanOrEqual(0.03);
  });

  it('finds nothing in onsets with no pulse', () => {
    expect(firstStrongBeat(new Array(400).fill(1), 40, 100)).toBeNull();
  });
});

describe('songTimeOfTake', () => {
  const clip = (takeId: string, start: number, offset: number, length: number) => ({ id: `${takeId}${start}`, takeId, start, offset, length });
  const track = (clips: ReturnType<typeof clip>[], reference = false) => ({ id: 't', name: 't', volume: 1, pan: 0, muted: false, solo: false, clips, ...(reference ? { reference: true as const } : {}) });

  it('is where a moment of a take plays, on its first clip that plays it', () => {
    const song = { tracks: [track([clip('a', 10, 2, 5), clip('a', 4, 0, 6)])] };
    expect(songTimeOfTake(song, 'a', 3)).toBe(7);
    expect(songTimeOfTake(song, 'a', 6.5)).toBe(14.5);
  });

  it('is null where nothing plays it, or only a reference does', () => {
    expect(songTimeOfTake({ tracks: [track([clip('a', 4, 0, 2)])] }, 'a', 3)).toBeNull();
    expect(songTimeOfTake({ tracks: [track([clip('a', 4, 0, 6)], true)] }, 'a', 3)).toBeNull();
  });
});
