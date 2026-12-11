/**
 * Audio samples carried between the engine and TypeScript as one base64 string of 16-bit little-endian
 * mono PCM (modules/song-audio `readSamples` and `writeSamples`). One string crosses the bridge far
 * faster than an array of a million numbers, and 16 bits is as much as a recording holds.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < ALPHABET.length; i++) t[ALPHABET.charCodeAt(i)] = i;
  return t;
})();

/** Samples from -1 to 1 (louder is clipped) as base64 16-bit PCM. */
export function pcmToBase64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    const s = Math.round(v < 0 ? v * 32768 : v * 32767);
    bytes[i * 2] = s & 0xff;
    bytes[i * 2 + 1] = (s >> 8) & 0xff;
  }
  return encode(bytes);
}

/** Base64 16-bit PCM as samples from -1 to 1. Throws on text that isn't base64. */
export function pcmFromBase64(text: string): Float32Array {
  const bytes = decode(text);
  const out = new Float32Array(bytes.length >> 1);
  for (let i = 0; i < out.length; i++) {
    let s = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
    if (s >= 0x8000) s -= 0x10000;
    out[i] = s / 32768;
  }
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
  for (let i = 0; i < codes.length; i += CHUNK) parts.push(String.fromCharCode.apply(null, Array.from(codes.subarray(i, i + CHUNK))));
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
