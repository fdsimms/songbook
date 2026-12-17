import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { kWeighting, SUB_BLOCK, dbLabel, fromDb, integratedLoudness, toDb } from '../../src/core/loudness';
import { clippedPlaces } from '../../src/core/mixCheck';
import { groupOf } from '../../src/core/groups';
import { lineIsOn, lineOf, lineValueAt } from '../../src/core/lines';
import { clipGain } from '../../src/core/timeline';
import type { Song, Track } from '../../src/core/types';
import { trackGain } from '../../src/core/volume';
import { StillDownloading } from './nodeFiles';

/**
 * `get_levels`: how loud each track and the mix are, in each marked section and over the whole song,
 * worked out from the recordings the clips play. It is a measurement of the recordings as they are
 * placed on the timeline, with each clip's volume, the track's volume and volume line, mute and solo and
 * the group's volume applied. It is not what the phone plays: the effects, ducking, pan, fades and the
 * whole mix's effects are not in it, so the numbers compare tracks and sections with each other, and
 * are not the loudness Share mix would come out at (Check the mix's Loudness does that, on the phone).
 *
 * Left and right are folded into one channel, at `RATE`, so a figure here reads a little lower than the
 * same sound measured in stereo.
 */

/** The rate each recording is read at. Enough for loudness: K-weighting ignores what is above it. */
export const RATE = 22050;
/** Seconds a waveform value covers, for finding clipped places (the same step the app reads recordings at). */
const PEAK_BUCKET = 0.05;

export type Decode = (path: string) => Promise<Float32Array>;

const run = promisify(execFile);

/** One recording as mono samples at `RATE`, read with the Mac's own `afconvert`, which reads what Tinpan records. */
export const decodeWithAfconvert: Decode = async (path) => {
  try {
    await access(path);
  } catch {
    // iCloud leaves a file it hasn't downloaded as a placeholder beside where it will be.
    await access(join(dirname(path), `.${basename(path)}.icloud`)).then(
      () => Promise.reject(new StillDownloading(basename(path))),
      () => Promise.reject(new Error(`${basename(path)} isn't in the song's folder.`)),
    );
  }
  const dir = await mkdtemp(join(tmpdir(), 'tinpan-levels-'));
  try {
    const out = join(dir, 'take.wav');
    await run('afconvert', ['-f', 'WAVE', '-d', `LEF32@${RATE}`, '-c', '1', path, out]);
    return floatsOf(await readFile(out));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

/** The samples of a WAVE file of 32-bit floats: the bytes of its `data` chunk. */
export function floatsOf(wav: Buffer): Float32Array {
  let at = 12;
  while (at + 8 <= wav.length) {
    const id = wav.toString('ascii', at, at + 4);
    const size = wav.readUInt32LE(at + 4);
    if (id === 'data') {
      const end = Math.min(wav.length, at + 8 + size);
      const count = Math.floor((end - (at + 8)) / 4);
      const out = new Float32Array(count);
      for (let i = 0; i < count; i++) out[i] = wav.readFloatLE(at + 8 + i * 4);
      return out;
    }
    at += 8 + size + (size % 2);
  }
  throw new Error("That recording couldn't be read.");
}

// ==== Measuring ====

/** The mean square of each 100 ms of the signal after K-weighting: what `integratedLoudness` takes. */
export function subBlocksOf(samples: Float32Array, rate: number): number[] {
  const [shelf, highPass] = kWeighting(rate);
  const size = Math.round(SUB_BLOCK * rate);
  const out: number[] = [];
  let [s1, s2, h1, h2] = [0, 0, 0, 0];
  let sum = 0;
  let n = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    // Direct form II transposed, one stage after the other.
    const y = shelf.b0 * x + s1;
    s1 = shelf.b1 * x - shelf.a1 * y + s2;
    s2 = shelf.b2 * x - shelf.a2 * y;
    const z = highPass.b0 * y + h1;
    h1 = highPass.b1 * y - highPass.a1 * z + h2;
    h2 = highPass.b2 * y - highPass.a2 * z;
    sum += z * z;
    if (++n === size) {
      out.push(sum / size);
      sum = 0;
      n = 0;
    }
  }
  if (n > 0) out.push(sum / size);
  return out;
}

/** A window's figures, or null when nothing plays in it. */
export interface Level {
  peak: string;
  loudness: string | null;
}

function levelOf(samples: Float32Array, blocks: readonly number[], from: number, to: number, rate: number): Level | null {
  const a = Math.max(0, Math.floor(from * rate));
  const b = Math.min(samples.length, Math.ceil(to * rate));
  let peak = 0;
  for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak === 0) return null;
  const loud = integratedLoudness(blocks.slice(Math.floor(from / SUB_BLOCK), Math.ceil(to / SUB_BLOCK)));
  return { peak: `${dbLabel(toDb(peak))} dB`, loudness: Number.isFinite(loud) ? `${dbLabel(loud)} LUFS` : null };
}

/** Each track's volume over the song as a gain, in steps of `PEAK_BUCKET`: the track's volume line while it is on, else 1. */
function volumeLineGain(track: Track, t: number): number {
  const line = lineOf(track, 'volume');
  return line && lineIsOn(track, 'volume') ? fromDb(lineValueAt(line.points, t)) : 1;
}

/** The track's recordings laid on the timeline at its own level (clip volume, track volume and line, the group's volume, mute and solo). */
export function trackSamples(song: Song, track: Track, audio: ReadonlyMap<string, Float32Array>, length: number, rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(length * rate));
  const group = groupOf(song.tracks, track);
  const gain = trackGain(track, song.tracks) * (group ? group.volume : 1);
  if (gain <= 0) return out;
  for (const c of track.clips) {
    const take = audio.get(c.takeId);
    if (!take) continue;
    const first = Math.round(c.offset * rate);
    const at = Math.round(c.start * rate);
    const n = Math.min(Math.round(c.length * rate), take.length - first, out.length - at);
    const clip = gain * clipGain(c, song.takes.find((t) => t.id === c.takeId));
    const line = !!track.volumeLine?.on && track.volumeLine.points.length > 0;
    // The line is followed in steps of a twentieth of a second, which is finer than any drawn change.
    const step = Math.round(PEAK_BUCKET * rate);
    let held = 1;
    for (let i = 0; i < n; i++) {
      if (line && i % step === 0) held = volumeLineGain(track, (at + i) / rate);
      out[at + i] += take[first + i] * clip * held;
    }
  }
  return out;
}

// ==== The answer ====

export interface Window {
  name: string;
  from: number;
  to: number;
}

/** The whole song, then each marked section. */
export function windowsOf(song: Song, length: number): Window[] {
  return [{ name: 'Whole song', from: 0, to: length }, ...song.sections.map((s) => ({ name: s.name, from: s.start, to: Math.min(length, s.end) }))];
}

/** The takes a song's clips play, so each is read once. */
export function takesPlayed(song: Song): string[] {
  return [...new Set(song.tracks.filter((t) => !t.isGroup).flatMap((t) => t.clips.map((c) => c.takeId)))];
}

/** Where each recording went over full scale: its waveform, `PEAK_BUCKET` seconds a value. */
function peaksOf(samples: Float32Array): number[] {
  const size = Math.round(PEAK_BUCKET * RATE);
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += size) {
    let peak = 0;
    for (let j = i; j < Math.min(samples.length, i + size); j++) peak = Math.max(peak, Math.abs(samples[j]));
    out.push(peak);
  }
  return out;
}

const NOTE =
  "Measured from the recordings as they sit on the timeline, with each clip's volume, the track's volume and volume line, mute, solo and a group's volume. Effects (including Compression's make-up gain), ducking, left and right, fades and the whole mix's effects are not in it, and left and right are folded into one, so compare tracks and sections with each other. It is not the loudness Share mix comes out at. Loudness is in LUFS (higher is louder); peak is the loudest single sample in dB below full scale (0 dB). A window shorter than a second or so has no loudness figure.";

export function describeLevels(song: Song, audio: ReadonlyMap<string, Float32Array>) {
  const tracks = song.tracks.filter((t) => !t.isGroup && !t.reference && t.clips.length > 0);
  const length = Math.max(0, ...tracks.flatMap((t) => t.clips.map((c) => c.start + c.length)));
  if (length <= 0) throw new Error('There is nothing on the timeline to measure yet.');
  const windows = windowsOf(song, length);
  const peaks = new Map([...audio].map(([id, s]) => [id, peaksOf(s)]));
  const mixed = new Float32Array(Math.ceil(length * RATE));
  const measured = tracks.map((track) => {
    const samples = trackSamples(song, track, audio, length, RATE);
    for (let i = 0; i < samples.length; i++) mixed[i] += samples[i];
    return { track, samples, blocks: subBlocksOf(samples, RATE) };
  });
  const mixBlocks = subBlocksOf(mixed, RATE);
  return {
    title: song.title,
    seconds: Math.round(length * 10) / 10,
    note: NOTE,
    windows: windows.map((w) => ({
      window: w.name,
      from: Math.round(w.from * 100) / 100,
      to: Math.round(w.to * 100) / 100,
      mix: levelOf(mixed, mixBlocks, w.from, w.to, RATE),
      tracks: measured.flatMap((m) => {
        const level = levelOf(m.samples, m.blocks, w.from, w.to, RATE);
        return level ? [{ track: m.track.name, ...level }] : [];
      }),
    })),
    // Recordings that went over full scale in the parts the clips play: what Check the mix's Clipping counts.
    recordingsClipped: measured
      .map((m) => ({ track: m.track.name, places: clippedPlaces(m.track.clips, peaks, PEAK_BUCKET) }))
      .filter((c) => c.places > 0),
  };
}
