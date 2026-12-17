/**
 * Audio samples carried between the engine and TypeScript as one base64 string of 32-bit float
 * little-endian PCM (modules/song-audio `readSamples` and `writeSamples` for mono, `readChannels` and
 * `writeChannels` for one or two channels interleaved). One string crosses the bridge far faster than an
 * array of a million numbers. Float, not 16-bit: a recording is 24-bit, and what's made from it (a tuned
 * take, a harmony) can go past full scale, which float keeps instead of squaring it off.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < ALPHABET.length; i++) t[ALPHABET.charCodeAt(i)] = i;
  return t;
})();

/** The bytes the engine sends and expects: a float's bytes in little-endian order. */
const LITTLE_ENDIAN = new Uint8Array(new Float32Array([1]).buffer)[3] === 0x3f;

/** Samples (full scale is -1 to 1; louder is kept, not clipped) as base64 32-bit float PCM. */
export function pcmToBase64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 4);
  if (LITTLE_ENDIAN) bytes.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.length * 4));
  else {
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < samples.length; i++) view.setFloat32(i * 4, samples[i], true);
  }
  return encode(bytes);
}

/** Base64 32-bit float PCM as samples. Throws on text that isn't base64. */
export function pcmFromBase64(text: string): Float32Array {
  const bytes = decode(text);
  const n = bytes.length >> 2;
  // Copied into a buffer of its own, so the floats line up on four bytes.
  if (LITTLE_ENDIAN) return new Float32Array(bytes.slice(0, n * 4).buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

/**
 * Interleaved samples (left, right, left, right... as modules/song-audio `readChannels` gives a stereo
 * file) as one array per channel. One channel comes back as it is.
 */
export function splitChannels(samples: Float32Array, channels: number): Float32Array[] {
  if (channels <= 1) return [samples];
  const n = Math.floor(samples.length / channels);
  const out = Array.from({ length: channels }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) out[c][i] = samples[i * channels + c];
  return out;
}

/** One array per channel, interleaved for `writeChannels`, as long as the shortest. One channel comes back as it is. */
export function joinChannels(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const n = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(n * channels.length);
  for (let i = 0; i < n; i++) for (let c = 0; c < channels.length; c++) out[i * channels.length + c] = channels[c][i];
  return out;
}

/** The channels mixed into one, each sample their average: what a stereo recording sounds like in mono. */
export function mixChannels(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const n = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(n);
  // A channel at a time, never a `for...of` over the channels for every sample: on a phone that made
  // a tenth of a second's standstill of a five minute stereo take.
  const sum = new Float64Array(n);
  for (let c = 0; c < channels.length; c++) {
    const channel = channels[c];
    for (let i = 0; i < n; i++) sum[i] += channel[i];
  }
  for (let i = 0; i < n; i++) out[i] = sum[i] / channels.length;
  return out;
}

function encode(bytes: Uint8Array): string {
  // Character codes into one array, turned into text a piece at a time: adding to a string four
  // characters at a time is several times slower for megabytes of audio.
  const codes = new Uint8Array(Math.ceil(bytes.length / 3) * 4);
  const table = new Uint8Array(64);
  for (let i = 0; i < 64; i++) table[i] = ALPHABET.charCodeAt(i);
  const PAD = 61; // '='
  let o = 0;
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    codes[o++] = table[a >> 2];
    codes[o++] = table[((a & 3) << 4) | (b >> 4)];
    codes[o++] = i + 1 < bytes.length ? table[((b & 15) << 2) | (c >> 6)] : PAD;
    codes[o++] = i + 2 < bytes.length ? table[c & 63] : PAD;
  }
  const parts: string[] = [];
  const CHUNK = 8192;
  for (let i = 0; i < codes.length; i += CHUNK) parts.push(String.fromCharCode.apply(null, codes.subarray(i, i + CHUNK) as unknown as number[]));
  return parts.join('');
}

function decode(text: string): Uint8Array {
  const clean = text.replace(/[\s=]+/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const v = code < 128 ? LOOKUP[code] : -1;
    if (v < 0) throw new Error('The audio came back damaged.');
    buffer = ((buffer << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}
