import { DRUM_SOUNDS, cleanRowEffects, cleanSample, isDrumSound, isOwnSound, rowFields, rowsField, soundsIn } from './drumRows';
import { hasHits } from './drumTracks';
import type { FileCopy } from './savedSounds';
import { checked, isStoredId } from './storedNames';
import type { DrumRow, DrumSample, DrumSound, Drums, Song, TrackEffects } from './types';

/**
 * Kits of the person's own: a Drums track's sounds saved under a name, to use in any song. A kit holds each
 * row that plays a sample of theirs, with how it's played, its loudness and where it sits, and never a beat.
 * They sit beside the songs as files, like saved sounds, so the iPhone and the Mac share them:
 *
 *     <songs>/Kits/<id>.json    the kit
 *     <songs>/Kits/<id>/<file>  its sound files, copied from the song
 *
 * Picking one copies its files into the song's `samples/` first and then changes the track's rows in one edit,
 * so Undo takes it back. Nothing remembers which was picked: `kitOn` reads it back off the track.
 */
export interface DrumKit {
  id: string;
  name: string;
  savedAt: string;
  sounds: KitRow[];
}

export interface KitRow {
  sound: DrumSound;
  /** `file` as it is in a song (`samples/<name>`); in the kit's folder it's the name alone. */
  sample: DrumSample;
  db?: number;
  pan?: number;
  effects?: TrackEffects;
}

/** The folder beside the songs that holds them. */
export const KITS = 'Kits';

const inKit = (file: string) => file.slice(file.indexOf('/') + 1);

export function parseKit(text: string): DrumKit | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || typeof r.name !== 'string' || !r.name.trim() || !Array.isArray(r.sounds)) return null;
  const sounds = r.sounds.flatMap((v): KitRow[] => {
    if (!v || typeof v !== 'object') return [];
    const row = v as Record<string, unknown>;
    const sample = cleanSample(row.sample);
    if (!isDrumSound(row.sound) || !sample) return [];
    const kept = rowFields({ db: row.db as number, pan: row.pan as number, effects: row.effects as TrackEffects }, row.sound);
    return [{ sound: row.sound, sample, ...(kept?.db ? { db: kept.db } : {}), ...(kept?.pan ? { pan: kept.pan } : {}), ...(kept?.effects ? { effects: kept.effects } : {}) }];
  });
  return { id: checked(r.id, isStoredId), name: r.name.trim(), savedAt: typeof r.savedAt === 'string' ? r.savedAt : new Date(0).toISOString(), sounds };
}

export function serializeKit(kit: DrumKit): string {
  return JSON.stringify(kit, null, 2) + '\n';
}

/** By name, as the Sound list shows them. */
export function sortedKits(kits: readonly DrumKit[]): DrumKit[] {
  return [...kits].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** What's wrong with a kit's name, or null when it will do (`exceptId` is the one being renamed). */
export function kitNameProblem(name: string, kits: readonly DrumKit[], exceptId: string | null = null): string | null {
  const n = name.trim();
  if (!n) return 'Give the kit a name.';
  const key = n.toLowerCase();
  if (key === 'tinpan kit') return 'Tinpan kit is the one that comes with Tinpan. Choose another name.';
  if (kits.some((k) => k.id !== exceptId && k.name.trim().toLowerCase() === key)) return `You already have a kit called ${n}. Choose another name.`;
  return null;
}

/** The rows of `drums` that play a sample of the person's own, as a kit keeps them. */
export function kitRows(drums: Drums): KitRow[] {
  return soundsIn(drums).flatMap((sound): KitRow[] => {
    const row = drums.rows?.[sound];
    return row?.sample ? [{ sound, sample: row.sample, ...(row.db ? { db: row.db } : {}), ...(row.pan ? { pan: row.pan } : {}), ...(row.effects ? { effects: row.effects } : {}) }] : [];
  });
}

/** A kit made from a track, and the files to copy from the song's folder into the kit's. */
export function kitFrom(drums: Drums, id: string, name: string, now: Date): { kit: DrumKit; copies: FileCopy[] } {
  const sounds = kitRows(drums);
  // Two rows can play one file.
  const files = [...new Set(sounds.map((s) => s.sample.file))];
  return { kit: { id, name: name.trim(), savedAt: now.toISOString(), sounds }, copies: files.map((from) => ({ from, to: inKit(from) })) };
}

/** The files to copy from a kit's folder into a song before the track names them. */
export function kitCopies(kit: DrumKit): FileCopy[] {
  return [...new Set(kit.sounds.map((s) => s.sample.file))].map((to) => ({ from: inKit(to), to }));
}

/** Whether the track's sounds are this kit's, as it was picked or saved. */
export function kitOn(drums: Drums, kit: DrumKit): boolean {
  const have = kitRows(drums);
  const read = (rows: readonly KitRow[]) => JSON.stringify([...rows].sort((a, b) => a.sound.localeCompare(b.sound)).map((r) => [r.sound, cleanSample(r.sample), r.db ?? 0, r.pan ?? 0, cleanRowEffects(r.effects) ?? null]));
  return have.length > 0 && read(have) === read(kit.sounds);
}

/** Whether any of Tinpan's own rows plays a sample in place of its sound. */
export function hasOwnSamples(drums: Pick<Drums, 'rows'>): boolean {
  return DRUM_SOUNDS.some((s) => !!drums.rows?.[s]?.sample);
}

/** The rows with one sound's settings swapped out, keeping its mute, solo, note and whether it's shown. */
function changeRows(drums: Drums, fn: (rows: Partial<Record<DrumSound, DrumRow>>) => void): Drums {
  const { rows, ...rest } = drums;
  const next = { ...rows };
  fn(next);
  return { ...rest, ...rowsField(next) };
}

function editTrackDrums(song: Song, trackId: string, fn: (drums: Drums) => Drums, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track?.drums) return song;
  const drums = fn(track.drums);
  if (JSON.stringify(drums) === JSON.stringify(track.drums)) return song;
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, drums } : t)), updatedAt: now.toISOString() };
}

/**
 * The track playing `kit`: its rows take the kit's sounds, loudness and place, and a row of the person's own
 * that the kit has is added. Rows the kit doesn't have go back to Tinpan's sound, or for one of the person's own,
 * go away unless it has hits, which keep its sound.
 */
export function withKit(song: Song, trackId: string, kit: DrumKit, now: Date): Song {
  return editTrackDrums(song, trackId, (d) => changeRows(d, (rows) => {
    const inIt = new Set(kit.sounds.map((s) => s.sound));
    for (const sound of soundsIn(d)) {
      const row = rows[sound];
      if (!row || inIt.has(sound) || !row.sample) continue;
      if (!isOwnSound(sound)) rows[sound] = { ...row, sample: undefined, db: undefined, pan: undefined, effects: undefined };
      else if (!hasHits(d, sound)) delete rows[sound];
    }
    for (const s of kit.sounds) rows[s.sound] = { ...rows[s.sound], sample: s.sample, db: s.db, pan: s.pan, effects: s.effects, shown: true };
  }), now);
}

/** Back to Tinpan's sounds: its own rows drop their samples, and a row of the person's own with no hits goes. */
export function withoutSamples(song: Song, trackId: string, now: Date): Song {
  return editTrackDrums(song, trackId, (d) => changeRows(d, (rows) => {
    for (const sound of soundsIn(d)) {
      const row = rows[sound];
      if (!row?.sample) continue;
      if (!isOwnSound(sound)) rows[sound] = { ...row, sample: undefined };
      else if (!hasHits(d, sound)) delete rows[sound];
    }
  }), now);
}
