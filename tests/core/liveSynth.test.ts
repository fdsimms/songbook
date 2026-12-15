import { describe, expect, it } from 'vitest';
import { LiveSynth, MAX_VOICES } from '../../src/core/liveSynth';
import { renderNotes } from '../../src/core/noteSound';
import { OUTPUT_RATE, SYNTH_VOICES, voiceShape } from '../../src/core/synth';
import type { Note } from '../../src/core/types';

const RATE = OUTPUT_RATE;

function rendered(notes: Note[], voice: (typeof SYNTH_VOICES)[number], seconds: number): Float32Array {
  const gen = renderNotes(notes, voice, seconds, RATE);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}

/** Plays `pitch` live from sample 0, lets it go after `held` samples, and renders `total`, in blocks of `block` as the engine asks. */
function played(voice: (typeof SYNTH_VOICES)[number], pitch: number, velocity: number, held: number, total: number, block = 256): Float32Array {
  const synth = new LiveSynth(voice, RATE);
  const out = new Float32Array(total);
  synth.noteOn(pitch, velocity);
  let at = 0;
  let off = false;
  while (at < total) {
    if (!off && at === held) {
      synth.noteOff(pitch);
      off = true;
    }
    const until = !off && held > at ? Math.min(held, total) : total;
    const frames = Math.min(block, until - at);
    synth.render(out, at, frames);
    at += frames;
  }
  return out;
}

describe('LiveSynth', () => {
  it('plays a held note the way a note track plays the same note, sample for sample', () => {
    for (const voice of SYNTH_VOICES) {
      const length = 0.8;
      const held = Math.round(length * RATE);
      const total = held + Math.round(voiceShape(voice).release * RATE) + 500;
      const note: Note = { id: 'n', pitch: 64, velocity: 100, start: 0, length };
      const want = rendered([note], voice, total / RATE);
      const got = played(voice, 64, 100, held, total);
      let worst = 0;
      for (let i = 0; i < total; i++) worst = Math.max(worst, Math.abs(got[i] - want[i]));
      expect(worst, voice).toBeLessThan(1e-6);
    }
  });

  it('gives the same sound in any size of block', () => {
    const a = played('warm', 57, 90, 30000, 70000, 64);
    const b = played('warm', 57, 90, 30000, 70000, 1024);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('falls silent after the release and frees the voice', () => {
    const synth = new LiveSynth('bright', RATE);
    synth.noteOn(60, 100);
    synth.render(new Float32Array(2000));
    synth.noteOff(60);
    const tail = new Float32Array(Math.round(voiceShape('bright').release * RATE) + 10);
    synth.render(tail);
    expect(synth.sounding).toBe(0);
    const after = new Float32Array(500);
    synth.render(after);
    expect(after.every((s) => Math.abs(s) < 1e-3)).toBe(true);
  });

  it('falls away from where a note let go during its attack had reached, without a jump', () => {
    const synth = new LiveSynth('warm', RATE);
    synth.noteOn(60, 127);
    const a = new Float32Array(1000);
    synth.render(a);
    synth.noteOff(60);
    const b = new Float32Array(1000);
    synth.render(b);
    // Still quiet: the attack had only just begun, and the release starts from there rather than from full.
    expect(Math.max(...Array.from(b).map(Math.abs))).toBeLessThan(0.05);
  });

  it('starts a key struck again afresh and keeps one voice for it', () => {
    const synth = new LiveSynth('soft', RATE);
    synth.noteOn(60, 100);
    synth.render(new Float32Array(100));
    synth.noteOn(60, 100);
    // The first is falling away, the second held.
    expect(synth.sounding).toBe(2);
    synth.render(new Float32Array(Math.round(voiceShape('soft').release * RATE) + 10));
    expect(synth.sounding).toBe(1);
  });

  it('plays at most MAX_VOICES notes, taking the place of one already let go first', () => {
    const synth = new LiveSynth('bright', RATE);
    for (let p = 40; p < 40 + MAX_VOICES; p++) synth.noteOn(p, 100);
    synth.noteOff(45);
    synth.noteOn(80, 100);
    expect(synth.sounding).toBe(MAX_VOICES);
    synth.noteOn(81, 100);
    expect(synth.sounding).toBe(MAX_VOICES);
  });

  it('lets every note go at once', () => {
    const synth = new LiveSynth('hollow', RATE);
    synth.noteOn(60, 100);
    synth.noteOn(64, 100);
    synth.render(new Float32Array(500));
    synth.allOff();
    synth.render(new Float32Array(Math.round(voiceShape('hollow').release * RATE) + 10));
    expect(synth.sounding).toBe(0);
  });
});
