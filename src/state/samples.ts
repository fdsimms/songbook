import { SongAudio } from '../../modules/song-audio';
import { PIECE_FRAMES, gatherPieces, interleavedPieces, pcmFromBase64, pcmToBase64 } from '../core/pcm';

/**
 * Samples to and from the engine a piece at a time (modules/song-audio `openRead`/`readMore`,
 * `openWrite`/`writeMore`), so a long take never crosses the bridge as one string several times the
 * size of its samples. src/core/pcm.ts cuts and joins the pieces.
 */

/** Interleaved samples as the engine read them: `channels` is 1 or 2, and `rate` the rate they were read at. */
export interface ReadAudio {
  samples: Float32Array;
  channels: number;
  rate: number;
}

/**
 * `length` seconds of the audio file at `path` from `from` (to its end when `length` is 0) at `rate`
 * (the file's own when 0): mixed to mono, or with `stereo` its own one or two channels interleaved, left first.
 */
export async function readAudio(path: string, rate: number, from: number, length: number, stereo: boolean): Promise<ReadAudio> {
  const engine = SongAudio!;
  const read = await engine.openRead(path, rate, from, length, stereo);
  const gather = gatherPieces(read.frames, read.channels);
  try {
    for (;;) {
      const text = await engine.readMore(read.id, PIECE_FRAMES);
      if (!text) break;
      gather.add(pcmFromBase64(text));
    }
  } catch (e) {
    // The engine ends the session itself when a read fails; this ends it when decoding here failed.
    void engine.closeRead(read.id).catch(() => undefined);
    throw e;
  }
  return { samples: gather.samples(), channels: read.channels, rate: read.rate };
}

/** `readAudio` mixed to mono at `rate`. */
export async function readMono(path: string, rate: number, from: number, length: number): Promise<Float32Array> {
  return (await readAudio(path, rate, from, length, false)).samples;
}

/** The audio file at `path` turned up by `gain`, its own channels at its own rate, in a new temporary file; returns its path. A piece at a time, so a long one is never held whole. */
export async function writeTurnedUp(path: string, gain: number): Promise<string> {
  const engine = SongAudio!;
  const read = await engine.openRead(path, 0, 0, 0, true);
  let id: string | null = null;
  try {
    id = await engine.openWrite(read.rate, read.channels);
    for (;;) {
      const text = await engine.readMore(read.id, PIECE_FRAMES);
      if (!text) break;
      const samples = pcmFromBase64(text);
      for (let i = 0; i < samples.length; i++) samples[i] *= gain;
      await engine.writeMore(id, pcmToBase64(samples));
    }
    return await engine.finishWrite(id);
  } catch (e) {
    void engine.closeRead(read.id).catch(() => undefined);
    if (id !== null) void engine.cancelWrite(id).catch(() => undefined);
    throw e;
  }
}

/** Samples at `rate`, one array or one per channel (one or two), written by the engine to a temporary file as a recording is; returns its path. */
export async function writeAudio(samples: Float32Array | readonly Float32Array[], rate: number): Promise<string> {
  const channels = samples instanceof Float32Array ? [samples] : samples;
  return writeParts(rate, channels.length, 1, () => Promise.resolve(channels));
}

/** `count` sounds of `channels` channels each at `rate`, written one after another to one temporary file as `writeAudio` writes one. Each is asked for once the one before is written, so only one is held at a time. */
export async function writeParts(rate: number, channels: number, count: number, make: (i: number) => Promise<readonly Float32Array[]>): Promise<string> {
  const engine = SongAudio!;
  const id = await engine.openWrite(rate, channels);
  try {
    for (let i = 0; i < count; i++) {
      for (const piece of interleavedPieces(await make(i))) await engine.writeMore(id, pcmToBase64(piece));
    }
    return await engine.finishWrite(id);
  } catch (e) {
    void engine.cancelWrite(id).catch(() => undefined);
    throw e;
  }
}
