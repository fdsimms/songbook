/**
 * Each song has a color of its own: the band at the top of the song screen, its tile in the song list
 * and in setlists, and the performance view. A song starts with one picked from its id, so songs made
 * one after another tend to differ; Song details can pick another, which is kept in the song's file
 * (`Song.color`) so the Mac shows the same one.
 *
 * Ten colors, each dark enough for white text on it (`light`). On a dark screen, text and lines in the song's
 * color use a brighter version (`dark`), since the plain color is too dim to read there. A song's tile and card are the
 * bright one on every screen, with dark ink on them (src/ui/SongTile.tsx).
 */

export const SONG_COLORS = [
  { key: 'ember', name: 'Ember', light: '#C9501D', dark: '#FF8F63' },
  { key: 'brick', name: 'Brick', light: '#B8323A', dark: '#FF8088' },
  { key: 'rose', name: 'Rose', light: '#B3366F', dark: '#FF85BA' },
  { key: 'plum', name: 'Plum', light: '#8A3FA0', dark: '#D99BF2' },
  { key: 'indigo', name: 'Indigo', light: '#3343C4', dark: '#9CA7FF' },
  { key: 'ocean', name: 'Ocean', light: '#1F6FA8', dark: '#7DC0F5' },
  { key: 'teal', name: 'Teal', light: '#137A7A', dark: '#5FD0CB' },
  { key: 'moss', name: 'Moss', light: '#4E7A2A', dark: '#A8D47C' },
  { key: 'ochre', name: 'Ochre', light: '#946500', dark: '#F0C25E' },
  { key: 'slate', name: 'Slate', light: '#4A5568', dark: '#AFB9CB' },
] as const;

export type SongColorKey = (typeof SONG_COLORS)[number]['key'];
export type SongColor = (typeof SONG_COLORS)[number];

export function isSongColorKey(v: unknown): v is SongColorKey {
  return SONG_COLORS.some((c) => c.key === v);
}

/** The color a song gets when none was picked: the same for the same id on every device. */
export function defaultSongColor(id: string): SongColorKey {
  // FNV-1a: ids made a moment apart differ only in their last characters, and this spreads those.
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return SONG_COLORS[h % SONG_COLORS.length].key;
}

/** The song's color: the one picked in Song details, or the one its id gives. */
export function songColorOf(song: { id: string; color?: string }): SongColor {
  const key = isSongColorKey(song.color) ? song.color : defaultSongColor(song.id);
  return SONG_COLORS.find((c) => c.key === key)!;
}

/** The first letter of a title, for its tile (and its picture on the lock screen). */
export function initialOf(title: string): string {
  return (title.trim()[0] ?? '♪').toUpperCase();
}

/** `a` mixed into `b`: 1 is all `a`, 0 all `b`. Both are #RRGGBB. */
export function mix(a: string, b: string, amount: number): string {
  const ca = rgb(a);
  const cb = rgb(b);
  const t = Math.max(0, Math.min(1, amount));
  return '#' + ca.map((v, i) => Math.round(v * t + cb[i] * (1 - t)).toString(16).padStart(2, '0').toUpperCase()).join('');
}

function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) throw new Error(`Not a color: ${hex}`);
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}
