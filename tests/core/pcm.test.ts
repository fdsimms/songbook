import { describe, expect, it } from 'vitest';
import { pcmFromBase64, pcmToBase64 } from '../../src/core/pcm';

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
