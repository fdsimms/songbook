import { describe, expect, it } from 'vitest';
import { joinChannels, mixChannels, pcmFromBase64, pcmToBase64, splitChannels } from '../../src/core/pcm';

/** What Swift's `Data.base64EncodedString()` gives for these 16-bit little-endian samples. */
function reference(samples: number[]): string {
  const view = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((s, i) => view.setInt16(i * 2, s, true));
  return btoa(String.fromCharCode(...new Uint8Array(view.buffer)));
}

describe('pcm', () => {
  it('writes 16-bit little-endian samples as standard base64', () => {
    expect(pcmToBase64(new Float32Array([0, 0.5, -0.5, 1, -1]))).toBe(reference([0, 16384, -16384, 32767, -32768]));
    // Every length of padding.
    for (const n of [1, 2, 3, 4]) {
      const s = new Float32Array(n).map((_, i) => (i + 1) / 10);
      expect(pcmToBase64(s)).toBe(reference([...s].map((v) => Math.round(v * 32767))));
    }
  });

  it('clips what is louder than full scale', () => {
    expect(pcmToBase64(new Float32Array([2, -3]))).toBe(reference([32767, -32768]));
  });

  it('reads back what Swift wrote', () => {
    const samples = [0, 1, -1, 12345, -12345, 32767, -32768];
    expect([...pcmFromBase64(reference(samples))].map((v) => Math.round(v * 32768))).toEqual(samples);
  });

  it('writes a long recording, many pieces of text put together, the same as one made in one go', () => {
    // Past several of the 8,192-character pieces the text is built from, and not a whole number of them.
    const samples = new Float32Array(40003).map((_, i) => Math.sin(i / 11) * 0.8);
    const ints = Int16Array.from(samples, (v) => Math.round(v < 0 ? v * 32768 : v * 32767));
    const view = new DataView(new ArrayBuffer(ints.length * 2));
    ints.forEach((v, i) => view.setInt16(i * 2, v, true));
    expect(pcmToBase64(samples)).toBe(Buffer.from(view.buffer).toString('base64'));
  });

  it('comes back the same through a long round trip', () => {
    const samples = new Float32Array(50001).map((_, i) => Math.sin(i / 7) * 0.9);
    const back = pcmFromBase64(pcmToBase64(samples));
    expect(back.length).toBe(samples.length);
    for (let i = 0; i < samples.length; i += 1013) expect(back[i]).toBeCloseTo(samples[i], 4);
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
