import { freeName } from './clipboard';
import { barsOf, hasBass, levelOf, withBars } from './drums';
import { DRUM_SOUNDS, MAX_SAMPLE_SECONDS, STARTING_ROWS, isOwnSound, rowFields, rowsField, soundLabel, soundsIn } from './drumRows';
import { DEFAULT_DUCK_SOUND } from './duck';
import { newId } from './id';
import { asInstrument } from './instruments';
import type { PluginInfo } from './plugins';
import type { DrumBeat, DrumRow, DrumSample, Drums, DrumSound, DrumSteps, KitSound, Song, Track, TrackPlugin } from './types';

/**
 * Changes to a Drums track's rows and its sound that reach past one beat: a row added, removed or changed for
 * the whole track, a row or the 808 moved to a track of its own, and the kit swapped for another app's drums.
 */

function editDrums(song: Song, trackId: string, fn: (drums: Drums) => Drums, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track?.drums) return song;
  const drums = fn(track.drums);
  if (JSON.stringify(drums) === JSON.stringify(track.drums)) return song;
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, drums } : t)), updatedAt: now.toISOString() };
}

/** Whether any beat or fill on the track hits `sound`. */
export function hasHits(drums: Drums, sound: DrumSound): boolean {
  return Object.values(drums.beats).some((b) => [...barsOf(b), ...(b.fill ? [b.fill] : [])].some((steps) => (steps[sound] ?? []).some((v) => levelOf(v) > 0)));
}

/** The rows in the grid. One with hits is always there, whatever it was set to, so nothing plays unseen. */
export function rowsShown(drums: Drums): DrumSound[] {
  return soundsIn(drums).filter((s) => (isOwnSound(s) ? !!drums.rows?.[s] : (drums.rows?.[s]?.shown ?? (STARTING_ROWS as readonly DrumSound[]).includes(s))) || hasHits(drums, s));
}

/** The rows Add a sound offers: the ones not in the grid. */
export function rowsToAdd(drums: Drums): KitSound[] {
  const shown = rowsShown(drums);
  return DRUM_SOUNDS.filter((s) => !shown.includes(s));
}

/** Why a file can't be a drum sound, or null when it can. */
export function sampleRefusal(name: string, duration: number): string | null {
  if (!(duration > 0)) return `${name} has no sound in it.`;
  if (duration > MAX_SAMPLE_SECONDS) return `${name} is longer than ${MAX_SAMPLE_SECONDS} seconds. To use a loop, add it from the Takes tab.`;
  return null;
}

/** Gives a row the person's own sound, or with null goes back to Tinpan's. An open hat's starts out cut off by the hat, as Tinpan's is. */
export function setRowSample(song: Song, trackId: string, sound: DrumSound, sample: DrumSample | null, now: Date): Song {
  return editDrums(song, trackId, (d) => {
    const row: DrumRow = { ...d.rows?.[sound] };
    if (sample) {
      // Changing the file keeps what the row is cut off by; its trim, tune and fade were for the old one.
      const chokedBy = row.sample ? row.sample.chokedBy : sound === 'openHat' ? 'hat' : undefined;
      row.sample = { ...sample, ...(chokedBy ? { chokedBy } : {}) };
      row.shown = true;
    } else delete row.sample;
    return withRow(d, sound, row);
  }, now);
}

/** A change to how a row's sample is played (its trim, tune, fade or what cuts it off). Undefined puts one back. */
export function editSample(song: Song, trackId: string, sound: DrumSound, patch: Partial<DrumSample>, now: Date): Song {
  return editDrums(song, trackId, (d) => {
    const sample = d.rows?.[sound]?.sample;
    return sample ? withRow(d, sound, { ...d.rows?.[sound], sample: { ...sample, ...patch } }) : d;
  }, now);
}

/** The id of a new row of the person's own. */
export function ownSound(now: Date): DrumSound {
  return `own-${newId(now)}`;
}

/** A row of its own for each of `added`, in the order given (`ids` from `ownSound`, so the caller knows which rows they are). */
export function addOwnRows(song: Song, trackId: string, added: readonly { sound: DrumSound; sample: DrumSample }[], now: Date): Song {
  return added.reduce((s, a) => setRowSample(s, trackId, a.sound, a.sample, now), song);
}

/** Changes one row's settings. */
export function editRow(song: Song, trackId: string, sound: DrumSound, patch: DrumRow, now: Date): Song {
  return editDrums(song, trackId, (d) => withRow(d, sound, { ...d.rows?.[sound], ...patch }), now);
}

function withRow(drums: Drums, sound: DrumSound, row: DrumRow): Drums {
  const { rows, ...rest } = drums;
  const { [sound]: _was, ...others } = rows ?? {};
  const kept = rowFields(row, sound);
  return { ...rest, ...rowsField(kept ? { ...others, [sound]: kept } : others) };
}

/** Each of the track's bars and fills changed, with what's left empty dropped. */
function mapSteps(drums: Drums, fn: (steps: DrumSteps) => DrumSteps): Drums['beats'] {
  return Object.fromEntries(
    Object.entries(drums.beats).map(([key, b]): [string, DrumBeat] => [key, withBars({ ...b, ...(b.fill ? { fill: fn(b.fill) } : {}) }, barsOf(b).map(fn))]),
  );
}

const without = (sound: DrumSound | 'bass') => (steps: DrumSteps): DrumSteps => {
  const { [sound]: _gone, ...rest } = steps;
  return rest;
};
const only = (sound: DrumSound | 'bass') => (steps: DrumSteps): DrumSteps => (steps[sound] ? { [sound]: steps[sound] } : {});

/** The row taken out of the grid, with its hits in every beat and its settings. Adding it again starts it afresh. */
export function removeRow(song: Song, trackId: string, sound: DrumSound, now: Date): Song {
  return editDrums(song, trackId, (d) => {
    const taken = { ...d, beats: mapSteps(d, without(sound)) };
    if (!isOwnSound(sound)) return withRow(taken, sound, { shown: false });
    const { rows, ...rest } = taken;
    const { [sound]: _gone, ...others } = rows ?? {};
    return { ...rest, ...rowsField(others) };
  }, now);
}

/** A new track right after `track`, in its group and with its volume, effects and sends, so what's moved to it sounds as it did. */
function beside(song: Song, track: Track, name: string, drums: Drums, now: Date): { track: Track; tracks: Track[] } {
  const made: Track = {
    ...track,
    id: newId(now),
    name: freeName(name, new Set(song.tracks.map((t) => t.name))),
    clips: [],
    drums,
    ...(track.plugins ? { plugins: track.plugins.map((p) => ({ ...p, id: newId(now) })) } : {}),
  };
  delete made.tab;
  delete made.lanes;
  if (made.plugins && track.plugins && made.effectOrder) {
    const ids = new Map(track.plugins.map((p, i) => [`plugin:${p.id}`, `plugin:${made.plugins![i].id}`]));
    made.effectOrder = made.effectOrder.map((s) => (ids.get(s) ?? s) as typeof s);
  }
  return { track: made, tracks: song.tracks.flatMap((t) => (t.id === track.id ? [t, made] : [t])) };
}

const hidden = (except?: DrumSound): NonNullable<Drums['rows']> => Object.fromEntries(STARTING_ROWS.filter((s) => s !== except).map((s) => [s, { shown: false }]));

/**
 * The row's hits moved to a Drums track of their own, named after it, on the same sound, so it can have its own
 * effects and volume. A track turned down on each of its hits (src/core/duck.ts) follows it there. Null when the
 * track has no other row to keep.
 */
export function moveRowOut(song: Song, trackId: string, sound: DrumSound, now: Date): { song: Song; track: Track } | null {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track?.drums || rowsShown(track.drums).every((s) => s === sound)) return null;
  const { bassDrive: _drive, bassSlide: _slide, rows, instrument, ...rest } = track.drums;
  const out = beside(
    song,
    track,
    soundLabel(track.drums, sound),
    {
      ...rest,
      beats: mapSteps(track.drums, only(sound)),
      ...rowsField({ ...hidden(sound), [sound]: { ...rows?.[sound], solo: false, shown: true } }),
      ...(instrument ? { instrument: { ...instrument, id: newId(now) } } : {}),
    },
    now,
  );
  const tracks = out.tracks.map((t) => (t.duck?.under === trackId && t.duck.onHits && (t.duck.sound ?? DEFAULT_DUCK_SOUND) === sound ? { ...t, duck: { ...t.duck, under: out.track.id } } : t));
  return { song: removeRow({ ...song, tracks }, trackId, sound, now), track: out.track };
}

/** What the 808's own track is called. */
export const BASS_TRACK_NAME = '808';

/** The track's 808 notes moved to a Drums track of their own on Tinpan's 808, which another app's drums don't have. Null when it has none. */
export function separate808(song: Song, trackId: string, now: Date): { song: Song; track: Track } | null {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track?.drums || !hasBass(track.drums)) return null;
  const { rows: _rows, instrument: _app, ...rest } = track.drums;
  const out = beside(song, track, BASS_TRACK_NAME, { ...rest, beats: mapSteps(track.drums, only('bass')), rows: hidden() }, now);
  const moved = editDrums({ ...song, tracks: out.tracks }, trackId, (d) => {
    const { bassDrive: _drive, bassSlide: _slide, ...kept } = d;
    return { ...kept, beats: mapSteps(d, without('bass')) };
  }, now);
  return { song: moved, track: out.track };
}

/** The track's beats played on `info`'s drums, and any 808 notes on a track of their own (`separate808`). The same app comes back as it was left. */
export function setDrumInstrument(song: Song, trackId: string, info: PluginInfo | TrackPlugin, now: Date): { song: Song; bassTrack: string | null } {
  const apart = separate808(song, trackId, now);
  const next = editDrums(apart?.song ?? song, trackId, (d) => ({ ...d, instrument: 'id' in info ? info : asInstrument(info, d.instrument, newId(now)) }), now);
  return { song: next, bassTrack: apart?.track.name ?? null };
}

/** Back to Tinpan's own kit. The app's drums are kept, switched off, so going back to them finds their settings. */
export function setTinpanKit(song: Song, trackId: string, now: Date): Song {
  return editDrums(song, trackId, (d) => (d.instrument?.on ? { ...d, instrument: { ...d.instrument, on: false } } : d), now);
}

/** What the card says once the 808 has moved. */
export function movedBassLine(name: string): string {
  return `The 808 notes moved to a new track, ${name}.`;
}

/** Whether 808 notes are left on a track playing another app's drums (the other device added them), which nothing plays. */
export function strandedBass(drums: Drums): boolean {
  return !!drums.instrument?.on && hasBass(drums);
}

/**
 * Files dropped on a Drums track, in the order dragged: on a row, it plays the first and each other gets a row
 * of its own; with no row (or one of the person's own that has since gone), each gets its own.
 */
export function dropSounds(song: Song, trackId: string, sound: DrumSound | null, samples: readonly DrumSample[], now: Date): Song {
  const drums = song.tracks.find((t) => t.id === trackId)?.drums;
  if (!drums) return song;
  const onRow = sound !== null && (!isOwnSound(sound) || !!drums.rows?.[sound]) ? sound : null;
  const rest = onRow ? samples.slice(1) : samples;
  const first = onRow && samples.length > 0 ? setRowSample(song, trackId, onRow, samples[0], now) : song;
  return rest.length > 0 ? addOwnRows(first, trackId, rest.map((sample) => ({ sound: ownSound(now), sample })), now) : first;
}
