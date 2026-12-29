/**
 * A plucked electric guitar string as an interface hears it, for tests: the harmonics of `hz` as a pluck near the bridge
 * leaves them, the high ones dying away first, `peak` at its loudest moment.
 */
export function pluck(hz: number, seconds: number, rate: number, peak: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  for (let n = 1; n <= 24 && n * hz < 5000; n++) {
    const level = Math.sin(n * Math.PI * 0.14) / n;
    const decay = 0.9 + 0.35 * n;
    // A real string's harmonics are a little sharp, which also keeps them from peaking together over and over.
    const w = (2 * Math.PI * n * hz * Math.sqrt(1 + 0.00006 * n * n)) / rate;
    for (let i = 0; i < out.length; i++) out[i] += level * Math.exp((-decay * i) / rate) * Math.sin(w * i);
  }
  const most = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < out.length; i++) out[i] *= peak / most;
  return out;
}

/** How loud `x` is on average (RMS). */
export const rms = (x: Float32Array): number => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);
