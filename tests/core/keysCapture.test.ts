import { describe, expect, it } from 'vitest';
import { KeysCapture, PAUSE_SECONDS, type KeyMoment } from '../../src/core/keysCapture';

const NOW = new Date(2026, 11, 15, 12);
/** Played along with the song at song time `t`, wall time `w`. */
const along = (t: number, w = t + 1000): KeyMoment => ({ song: { at: t, loop: null }, wall: w });
/** Played with the song stopped, at wall time `w`. */
const stopped = (w: number): KeyMoment => ({ song: null, wall: w });
const shape = (made: ReturnType<KeysCapture['keep']>) => made?.notes.map((n) => [n.pitch, +n.start.toFixed(3), +n.length.toFixed(3)]) ?? null;

describe('keeping what was just played', () => {
  it('has nothing to keep before anything is played', () => {
    const k = new KeysCapture();
    expect(k.played).toBe(0);
    expect(k.keep(stopped(10), 0, NOW)).toBeNull();
  });

  it('places notes played along with the song where they were played', () => {
    const k = new KeysCapture();
    k.songStarted();
    k.down(60, 90, along(4.2));
    k.up(60, along(4.7));
    k.down(64, 80, along(5));
    k.up(64, along(5.5));
    expect(k.played).toBe(2);
    expect(shape(k.keep(along(6), 0, NOW))).toEqual([
      [60, 4.2, 0.5],
      [64, 5, 0.5],
    ]);
  });

  it('starts notes played with the song stopped at the playhead, spaced as they were played', () => {
    const k = new KeysCapture();
    k.down(60, 90, stopped(100));
    k.up(60, stopped(100.4));
    k.down(67, 90, stopped(101));
    k.up(67, stopped(101.25));
    expect(shape(k.keep(stopped(103), 8, NOW))).toEqual([
      [60, 8, 0.4],
      [67, 9, 0.25],
    ]);
  });

  it('forgets a run once it has been kept, so it is not added twice', () => {
    const k = new KeysCapture();
    k.down(60, 90, stopped(1));
    k.up(60, stopped(2));
    expect(k.keep(stopped(3), 0, NOW)).not.toBeNull();
    expect(k.played).toBe(0);
    expect(k.keep(stopped(4), 0, NOW)).toBeNull();
  });

  it('starts a new run after a pause with the song stopped', () => {
    const k = new KeysCapture();
    k.down(60, 90, stopped(1));
    k.up(60, stopped(2));
    k.down(62, 90, stopped(2 + PAUSE_SECONDS + 0.5));
    k.up(62, stopped(3 + PAUSE_SECONDS + 0.5));
    expect(k.played).toBe(1);
    expect(shape(k.keep(stopped(20), 0, NOW))).toEqual([[62, 0, 1]]);
  });

  it('keeps one run going through a short pause, or while a note is still sounding', () => {
    const k = new KeysCapture();
    k.down(60, 90, stopped(1));
    k.up(60, stopped(2));
    k.down(62, 90, stopped(2 + PAUSE_SECONDS - 0.5));
    // Held through a long stretch: the next key still belongs with it.
    k.down(64, 90, stopped(30));
    expect(k.played).toBe(3);
  });

  it('keeps one run going while the sustain pedal holds a note', () => {
    const k = new KeysCapture();
    k.pedal(true, stopped(0));
    k.down(60, 90, stopped(1));
    k.up(60, stopped(1.5));
    k.down(64, 90, stopped(20));
    k.pedal(false, stopped(21));
    k.up(64, stopped(22));
    expect(shape(k.keep(stopped(23), 0, NOW))).toEqual([
      [60, 0, 20],
      [64, 19, 2],
    ]);
  });

  it('starts a new run when the song starts, and another when it stops', () => {
    const k = new KeysCapture();
    k.down(60, 90, stopped(1));
    k.up(60, stopped(1.2));
    k.songStarted();
    k.down(62, 90, along(3, 2));
    k.up(62, along(3.5, 2.5));
    expect(k.played).toBe(1);
    k.songStarted();
    k.down(64, 90, along(0, 4));
    expect(k.played).toBe(1);
    k.up(64, along(0.5, 4.5));
    k.down(65, 90, stopped(5));
    k.up(65, stopped(5.5));
    expect(shape(k.keep(stopped(6), 2, NOW))).toEqual([[65, 2, 0.5]]);
  });

  it('ends a note let go after the song stopped where the song was last heard', () => {
    const k = new KeysCapture();
    k.songStarted();
    k.down(60, 90, along(1));
    k.down(64, 90, along(2.5));
    k.up(64, along(3));
    k.up(60, stopped(5000));
    expect(shape(k.keep(stopped(5001), 0, NOW))).toEqual([
      [60, 1, 2],
      [64, 2.5, 0.5],
    ]);
  });

  it('lets go of keys still down when Keep is pressed', () => {
    const k = new KeysCapture();
    k.songStarted();
    k.down(60, 90, along(2));
    expect(shape(k.keep(along(3.5), 0, NOW))).toEqual([[60, 2, 1.5]]);
  });

  it('forgets everything when cleared, for a recording that writes it down instead', () => {
    const k = new KeysCapture();
    k.down(60, 90, stopped(1));
    k.clear();
    expect(k.played).toBe(0);
    expect(k.keep(stopped(2), 0, NOW)).toBeNull();
  });
});
