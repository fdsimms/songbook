/**
 * Samples as a WAV file, for a computer with no engine to write one (src/core/dryTracks.ts): 24-bit, which every
 * music app and game engine reads and which holds more than these sounds have.
 */

const BYTES = 3;
const FULL = 0x7fffff;

/** `channels` (each as long as the first, -1 to 1, anything past that held there) as the bytes of a 24-bit WAV at `rate`. */
export function wavFile(channels: readonly Float32Array[], rate: number): Uint8Array {
  const frames = channels[0]?.length ?? 0;
  const frame = channels.length * BYTES;
  const data = frames * frame;
  // A chunk of an odd length is followed by a zero its length leaves out.
  const out = new Uint8Array(44 + data + (data % 2));
  const view = new DataView(out.buffer);
  const tag = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  view.setUint32(4, out.length - 8, true);
  tag(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * frame, true);
  view.setUint16(32, frame, true);
  view.setUint16(34, BYTES * 8, true);
  tag(36, 'data');
  view.setUint32(40, data, true);
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (const channel of channels) {
      const v = Math.round(Math.max(-1, Math.min(1, channel[i])) * FULL);
      out[at++] = v & 0xff;
      out[at++] = (v >> 8) & 0xff;
      out[at++] = (v >> 16) & 0xff;
    }
  }
  return out;
}
