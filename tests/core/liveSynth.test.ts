import { describe, expect, it } from 'vitest';
import { LiveSynth, MAX_VOICES, STEAL_RELEASE } from '../../src/core/liveSynth';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PER_NOTE, SOFT_KNEE, SOFT_TOP, renderNotes } from '../../src/core/noteSound';
import { isSweep, LIVE_SWEEP } from '../../src/core/sweep';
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
      // A live sweep always takes LIVE_SWEEP, so it's the same as the track's only when held that long.
      const length = isSweep(voice) ? LIVE_SWEEP : 0.8;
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

  it('plays a dense chord as loud as a note track plays it, sample for sample', () => {
    for (const voice of SYNTH_VOICES) {
      const pitches = [48, 55, 60, 64, 67, 72];
      const length = isSweep(voice) ? LIVE_SWEEP : 0.5;
      const held = Math.round(length * RATE);
      const total = held + Math.round(voiceShape(voice).release * RATE) + 200;
      const want = rendered(pitches.map((p, i) => ({ id: `n${i}`, pitch: p, velocity: 127, start: 0, length })), voice, total / RATE);
      const synth = new LiveSynth(voice, RATE);
      for (const p of pitches) synth.noteOn(p, 127);
      const got = new Float32Array(total);
      synth.render(got, 0, held);
      for (const p of pitches) synth.noteOff(p);
      synth.render(got, held, total - held);
      let worst = 0;
      let top = 0;
      for (let i = 0; i < total; i++) {
        worst = Math.max(worst, Math.abs(got[i] - want[i]));
        top = Math.max(top, Math.abs(got[i]));
      }
      expect(worst, voice).toBeLessThan(1e-5);
      expect(top, voice).toBeLessThanOrEqual(SOFT_TOP + 1e-6);
    }
  });

  it('has the same loudness and rounding off as Synth.swift', () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/Synth.swift'), 'utf8');
    expect(swift).toContain(`static let perNote = ${PER_NOTE}`);
    expect(swift).toContain(`static let knee = ${SOFT_KNEE}`);
    expect(swift).toContain(`static let top = ${SOFT_TOP}`);
    expect(swift).toContain(`static let maxVoices = ${MAX_VOICES}`);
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
    expect(synth.pitches).not.toContain(45);
    synth.noteOn(81, 100);
    expect(synth.sounding).toBe(MAX_VOICES);
    // Then the oldest key still down.
    expect(synth.pitches).not.toContain(40);
  });

  it('takes the place of a note the pedal holds before a key still down', () => {
    const synth = new LiveSynth('bright', RATE);
    for (let p = 40; p < 40 + MAX_VOICES - 1; p++) synth.noteOn(p, 100);
    synth.pedal(true);
    synth.noteOn(70, 100);
    synth.noteOff(70);
    synth.noteOn(71, 100);
    expect(synth.pitches).not.toContain(70);
    expect(synth.pitches).toContain(40);
  });

  it('lets a note whose place was taken fall away over a few milliseconds instead of stopping dead', () => {
    // Quiet enough that nothing is rounded off, so the notes simply add up and can be taken apart.
    const v = 5;
    const start = 4000;
    const chord = (from: number) => {
      const synth = new LiveSynth('soft', RATE);
      for (let p = from; p < 40 + MAX_VOICES; p++) synth.noteOn(p, v);
      const out = new Float32Array(start + 2000);
      synth.render(out, 0, start);
      synth.noteOn(90, v);
      synth.render(out, start, 2000);
      return out;
    };
    // All sixteen, the seventeenth taking the oldest's place; and the same without that oldest note at all.
    const taken = chord(40);
    const without = chord(41);
    const lone = new LiveSynth('soft', RATE);
    lone.noteOn(40, v);
    const alone = new Float32Array(start + 2000);
    lone.render(alone);
    const fade = Math.round(STEAL_RELEASE * RATE);
    expect(fade).toBeGreaterThan(100);
    for (let i = 0; i < 2000; i++) {
      const left = taken[start + i] - without[start + i];
      const want = i < fade ? alone[start + i] * (1 - i / fade) : 0;
      expect(left).toBeCloseTo(want, 5);
    }
    // It was still sounding when it was taken over, so stopping it dead would have been a jump.
    expect(Math.abs(alone[start])).toBeGreaterThan(0.002);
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

  it('holds a note let go while the pedal is down until the pedal comes up', () => {
    const synth = new LiveSynth('bright', RATE);
    const release = Math.round(voiceShape('bright').release * RATE) + 10;
    synth.pedal(true);
    synth.noteOn(60, 100);
    synth.render(new Float32Array(500));
    synth.noteOff(60);
    synth.render(new Float32Array(release));
    expect(synth.sounding).toBe(1);
    synth.pedal(false);
    synth.render(new Float32Array(release));
    expect(synth.sounding).toBe(0);
  });

  it('sounds the same under the pedal as a note held down for as long', () => {
    const held = played('soft', 64, 90, 4000, 20000);
    const synth = new LiveSynth('soft', RATE);
    const out = new Float32Array(20000);
    synth.pedal(true);
    synth.noteOn(64, 90);
    synth.render(out, 0, 1000);
    synth.noteOff(64);
    synth.render(out, 1000, 3000);
    synth.pedal(false);
    synth.render(out, 4000, 16000);
    for (let i = 0; i < out.length; i++) expect(out[i]).toBeCloseTo(held[i], 6);
  });

  it('lets go only the notes the pedal held, leaving keys still down sounding', () => {
    const synth = new LiveSynth('hollow', RATE);
    const release = Math.round(voiceShape('hollow').release * RATE) + 10;
    synth.noteOn(60, 100);
    synth.pedal(true);
    synth.noteOn(64, 100);
    synth.noteOff(64);
    synth.pedal(false);
    synth.render(new Float32Array(release));
    expect(synth.sounding).toBe(1);
  });

  it('starts a key struck again under the pedal afresh', () => {
    const synth = new LiveSynth('warm', RATE);
    const release = Math.round(voiceShape('warm').release * RATE) + 10;
    synth.pedal(true);
    synth.noteOn(60, 100);
    synth.noteOff(60);
    synth.noteOn(60, 100);
    synth.render(new Float32Array(release));
    // The first fell away when struck again; the second is held by the pedal after its key comes up.
    expect(synth.sounding).toBe(1);
    synth.noteOff(60);
    synth.render(new Float32Array(release));
    expect(synth.sounding).toBe(1);
  });

  it('lets the pedal go with every note', () => {
    const synth = new LiveSynth('bright', RATE);
    const release = Math.round(voiceShape('bright').release * RATE) + 10;
    synth.pedal(true);
    synth.allOff();
    synth.noteOn(60, 100);
    synth.noteOff(60);
    synth.render(new Float32Array(release));
    expect(synth.sounding).toBe(0);
  });
});
