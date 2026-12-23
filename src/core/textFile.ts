/**
 * A file's bytes as text, for a song sheet picked from Files (src/core/songText.ts). Song sheets come from
 * everywhere, so besides UTF-8 this reads UTF-16 with its mark and the old Windows encoding, which is what
 * a file that isn't valid UTF-8 nearly always is. A file with a zero byte in it isn't text at all.
 */
export function decodeText(bytes: Uint8Array): string {
  const [a, b] = bytes;
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) out += String.fromCharCode(a === 0xff ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]);
    return out;
  }
  if (bytes.includes(0)) throw new Error('It has no text in it. Pick a text or ChordPro file.');
  return utf8(bytes) ?? windows(bytes);
}

/** Decoded here rather than by TextDecoder, whose `fatal` isn't there on every engine the app runs on. Null when it isn't UTF-8. */
function utf8(bytes: Uint8Array): string | null {
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    const more = b < 0x80 ? 0 : b >= 0xc2 && b < 0xe0 ? 1 : b >= 0xe0 && b < 0xf0 ? 2 : b >= 0xf0 && b < 0xf5 ? 3 : -1;
    if (more < 0 || i + more >= bytes.length + (more === 0 ? 1 : 0)) return null;
    let code = more === 0 ? b : b & (0x3f >> more);
    for (let k = 1; k <= more; k++) {
      if ((bytes[i + k] & 0xc0) !== 0x80) return null;
      code = (code << 6) | (bytes[i + k] & 0x3f);
    }
    out += String.fromCodePoint(code);
    i += more + 1;
  }
  return out.replace(/^\uFEFF/, '');
}

/** Windows-1252's characters from 0x80 to 0x9f, where it differs from Unicode; a gap is a byte it doesn't use. */
const WINDOWS = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

function windows(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b >= 0x80 && b < 0xa0 ? WINDOWS[b - 0x80] : String.fromCharCode(b);
  return out;
}
