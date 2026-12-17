import { describe, expect, it } from 'vitest';
import { gatherPieces, interleavedPieces, joinChannels, mixChannels, pcmFromBase64, pcmToBase64, splitChannels } from '../../src/core/pcm';

/** What Swift's `Data.base64EncodedString()` gives for these 32-bit float little-endian samples. */
function reference(samples: number[]): string {
  const view = new DataView(new ArrayBuffer(samples.length * 4));
  samples.forEach((s, i) => view.setFloat32(i * 4, s, true));
  return Buffer.from(view.buffer).toString('base64');
}

describe('pcm', () => {
  it('writes 32-bit float little-endian samples as standard base64', () => {
    expect(pcmToBase64(new Float32Array([0, 0.5, -0.5, 1, -1]))).toBe(reference([0, 0.5, -0.5, 1, -1]));
    // Every length of padding (four bytes a sample leaves one, two or none over).
    for (const n of [1, 2, 3, 4]) {
      const s = new Float32Array(n).map((_, i) => (i + 1) / 10);
      expect(pcmToBase64(s)).toBe(reference([...s]));
    }
  });

  it('keeps what is louder than full scale', () => {
    expect([...pcmFromBase64(pcmToBase64(new Float32Array([2, -3, 1.25])))]).toEqual([2, -3, 1.25]);
  });

  it('keeps a quiet sample a 16-bit carrier would have lost', () => {
    const quiet = Math.fround(1e-6);
    expect(pcmFromBase64(pcmToBase64(new Float32Array([quiet])))[0]).toBe(quiet);
  });

  it('reads back what Swift wrote', () => {
    const samples = [0, 1, -1, 0.123, -0.456, 1.5].map((v) => Math.fround(v));
    expect([...pcmFromBase64(reference(samples))]).toEqual(samples);
  });

  it('reads part of a larger buffer as only that part', () => {
    const all = new Float32Array([9, 0.25, -0.75, 9]);
    expect([...pcmFromBase64(pcmToBase64(all.subarray(1, 3)))]).toEqual([0.25, -0.75]);
  });

  it('writes a long recording, many pieces of text put together, the same as one made in one go', () => {
    // Past several of the 8,192-character pieces the text is built from, and not a whole number of them.
    const samples = new Float32Array(40003).map((_, i) => Math.sin(i / 11) * 0.8);
    expect(pcmToBase64(samples)).toBe(Buffer.from(samples.buffer).toString('base64'));
  });

  it('comes back exactly the same through a long round trip', () => {
    const samples = new Float32Array(50001).map((_, i) => Math.sin(i / 7) * 0.9);
    const back = pcmFromBase64(pcmToBase64(samples));
    expect(back.length).toBe(samples.length);
    for (let i = 0; i < samples.length; i += 1013) expect(back[i]).toBe(samples[i]);
  });

  it('reads an empty string as no samples and refuses what isn\'t base64', () => {
    expect(pcmFromBase64('')).toHaveLength(0);
    expect(() => pcmFromBase64('not*base64')).toThrow();
  });
});

describe('channels', () => {
  it('splits interleaved stereo into left and right, and joins them back', () => {
    const both = new Float32Array([0.1, -0.1, 0.2, -0.2, 0.3, -0.3]);
    const [l, r] = splitChannels(both, 2);
    expect([...l]).toEqual([0.1, 0.2, 0.3].map((v) => Math.fround(v)));
    expect([...r]).toEqual([-0.1, -0.2, -0.3].map((v) => Math.fround(v)));
    expect([...joinChannels([l, r])]).toEqual([...both]);
  });

  it('leaves one channel as it is', () => {
    const one = new Float32Array([0.5, 0.25]);
    expect(splitChannels(one, 1)[0]).toBe(one);
    expect(joinChannels([one])).toBe(one);
    expect(mixChannels([one])).toBe(one);
  });

  it('mixes channels to their average', () => {
    expect([...mixChannels([new Float32Array([1, 0.5]), new Float32Array([0, -0.5])])]).toEqual([0.5, 0]);
  });
});

describe('pieces', () => {
  const ramp = (n: number, from = 0) => Float32Array.from({ length: n }, (_, i) => (from + i) / 1000);

  it('gathers pieces into the room made for them, without copying when the estimate was right', () => {
    const gather = gatherPieces(10, 1);
    gather.add(ramp(4));
    gather.add(ramp(6, 4));
    expect(Array.from(gather.samples())).toEqual(Array.from(ramp(10)));
    expect(gather.samples().buffer.byteLength).toBe(10 * 4);
  });

  it('gives only what arrived when fewer frames came than expected', () => {
    const gather = gatherPieces(100, 2);
    gather.add(ramp(6));
    expect(Array.from(gather.samples())).toEqual(Array.from(ramp(6)));
  });

  it('grows when more arrive than expected, keeping what came before', () => {
    const gather = gatherPieces(3, 1);
    for (let i = 0; i < 5; i++) gather.add(ramp(3, i * 3));
    expect(Array.from(gather.samples())).toEqual(Array.from(ramp(15)));
  });

  it('gathers from nothing expected, and is empty when nothing arrived', () => {
    expect(gatherPieces(0, 1).samples().length).toBe(0);
    const gather = gatherPieces(0, 2);
    gather.add(ramp(4));
    expect(gather.samples().length).toBe(4);
  });

  it('drops a half frame at the end of interleaved pieces', () => {
    const gather = gatherPieces(2, 2);
    gather.add(ramp(5));
    expect(gather.samples().length).toBe(4);
  });

  it('cuts one channel into views of it, each `frames` long but the last', () => {
    const mono = ramp(10);
    const pieces = [...interleavedPieces([mono], 4)];
    expect(pieces.map((p) => p.length)).toEqual([4, 4, 2]);
    expect(pieces[1].buffer).toBe(mono.buffer);
    expect(pieces.flatMap((p) => Array.from(p))).toEqual(Array.from(mono));
  });

  it('interleaves two channels a piece at a time, the same as interleaving them whole', () => {
    const left = ramp(7);
    const right = ramp(9, 500);
    const pieces = [...interleavedPieces([left, right], 3)];
    expect(pieces.map((p) => p.length)).toEqual([6, 6, 2]);
    expect(pieces.flatMap((p) => Array.from(p))).toEqual(Array.from(joinChannels([left, right])));
  });

  it('round-trips a long sound through pieces of base64', () => {
    const sound = ramp(1000);
    const gather = gatherPieces(1000, 1);
    for (const piece of interleavedPieces([sound], 128)) gather.add(pcmFromBase64(pcmToBase64(piece)));
    expect(Array.from(gather.samples())).toEqual(Array.from(sound));
  });

  it('gives no pieces for an empty sound', () => {
    expect([...interleavedPieces([new Float32Array(0)], 4)]).toEqual([]);
  });
});
