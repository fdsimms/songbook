import { rowMix, type RowSong } from './drumEffects';
import { effectOrderOf, isUsualOrder, pluginStep } from './effectOrder';
import { effectsOf } from './effects';
import { CLICK, GUITAR_TEMPO, guitarTempo, parseBeat } from './guitarBeat';
import { GUITAR_SOUNDS, GUITAR_TRACK, type GuitarSound } from './guitarSounds';
import { nativePlugins, parsePlugins, pluginsOf, samePlugin, type PluginInfo } from './plugins';
import { savedSoundOf, sortedSounds, soundFromTrack, withSavedSound, type FileCopy, type SavedSound } from './savedSounds';
import { newSong, parseSong } from './song';
import type { MixEntry } from './timeline';
import type { Song, Track, TrackEffects, TrackPlugin } from './types';

/**
 * The Guitar tab: a guitar plugged into the device, heard through an amp and effects with no song needed. The engine plays
 * whatever it's told here (`guitarMix`, modules/song-audio/ios/Guitar.swift), and src/core/guitarInput.ts says when it's on.
 *
 * Its sounds are the tracks of a small song of its own that no screen lists: one track a sound, the picked one being heard. So a
 * sound keeps what's changed on it until it's put back, and every card, plugin and saved sound the app has for a track works on
 * it as it is. The song's tempo is the tab's, which the echo and the beat follow.
 *
 * It's kept on this device (src/state/storage.ts `loadGuitar`), like the settings: the interface plugged in here and the sound
 * picked on it are this device's. Sounds saved with a name are saved sounds like any other, shared through iCloud.
 *
 * The amp is Tinpan's own effect (src/core/amp.ts) or a plugin standing in for it (`TrackPlugin.amp`): an amp app like ToneX, played
 * inside Tinpan at the very place Tinpan's amp has in the order.
 */
export interface Guitar {
  version: 1;
  /** Its switch: on, it comes on by itself while the tab is open and something is plugged in (`turnsOnItself`). */
  on: boolean;
  /** The picked sound's track. */
  sound: string;
  song: Song;
  /** For a track made from a saved sound, which save of it, and the plugin settings files it was made with, to tell whether it has changed since. */
  from: Record<string, { savedAt: string; states: string }>;
  /** Plugins used as the amp before, with their settings, so picking one again brings it back as it was. */
  amps: TrackPlugin[];
  /** The input picked for it, or null for whichever audio interface is plugged in. */
  input: string | null;
  /** Which of an interface's inputs it's on, by the interface's id. */
  channels: Record<string, number>;
  /** What plays along (`GUITAR_BEATS`). */
  beat: string;
}

/** The id of the guitar's own song, and so the folder its plugins' settings are in. */
export const GUITAR_SONG = 'guitar';

const SAVED = `${GUITAR_TRACK}saved-`;

export const savedTrackId = (soundId: string): string => SAVED + soundId;
/** The saved sound a track was made from, null for one the app comes with. */
export const savedIdOfTrack = (trackId: string): string | null => (trackId.startsWith(SAVED) ? trackId.slice(SAVED.length) : null);

const blank = (id: string, name: string, color: number): Track => ({ id, name, volume: 1, pan: 0, muted: false, solo: false, clips: [], color });

function readyMade(s: GuitarSound): Track {
  return { ...blank(s.id, s.name, s.color), effects: s.effects };
}

export function newGuitar(now: Date): Guitar {
  return {
    version: 1,
    on: true,
    sound: GUITAR_SOUNDS[0].id,
    song: { ...newSong('Guitar', now), id: GUITAR_SONG, bpm: GUITAR_TEMPO, tracks: GUITAR_SOUNDS.map(readyMade) },
    from: {},
    amps: [],
    input: null,
    channels: {},
    beat: CLICK,
  };
}

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** The guitar as kept, or as it starts when there's none or it can't be read. The sounds the app comes with are always there, first and in order. */
export function parseGuitar(text: string | null, now: Date): Guitar {
  const fresh = newGuitar(now);
  if (!text) return fresh;
  let r: Record<string, unknown>;
  let kept: Song;
  try {
    r = record(JSON.parse(text));
    kept = parseSong(JSON.stringify(r.song));
  } catch {
    return fresh;
  }
  const own = GUITAR_SOUNDS.map((s) => {
    const was = kept.tracks.find((t) => t.id === s.id);
    return was ? { ...was, name: s.name, color: s.color } : readyMade(s);
  });
  const saved = kept.tracks.filter((t) => savedIdOfTrack(t.id));
  const tracks = [...own, ...saved];
  const from: Guitar['from'] = {};
  for (const [id, v] of Object.entries(record(r.from))) {
    const { savedAt, states } = record(v);
    if (typeof savedAt === 'string' && typeof states === 'string' && saved.some((t) => t.id === id)) from[id] = { savedAt, states };
  }
  const channels: Guitar['channels'] = {};
  for (const [uid, v] of Object.entries(record(r.channels))) if (typeof v === 'number' && Number.isInteger(v) && v >= 0) channels[uid] = v;
  return {
    version: 1,
    on: r.on !== false,
    sound: tracks.some((t) => t.id === r.sound) ? (r.sound as string) : fresh.sound,
    song: { ...fresh.song, createdAt: kept.createdAt, updatedAt: kept.updatedAt, bpm: guitarTempo(kept.bpm), tracks },
    from,
    amps: parsePlugins(r.amps) ?? [],
    input: typeof r.input === 'string' ? r.input : null,
    channels,
    beat: parseBeat(r.beat),
  };
}

export function serializeGuitar(guitar: Guitar): string {
  return JSON.stringify(guitar) + '\n';
}

// ==== Its sounds ====

/** The track that's heard. */
export function pickedSound(guitar: Guitar): Track {
  return guitar.song.tracks.find((t) => t.id === guitar.sound) ?? guitar.song.tracks[0];
}

export function withTrack(guitar: Guitar, trackId: string, changes: Partial<Track>): Guitar {
  return { ...guitar, song: { ...guitar.song, tracks: guitar.song.tracks.map((t) => (t.id === trackId ? { ...t, ...changes } : t)) } };
}

/** Whether a saved sound is offered on the Guitar tab: one saved there, or on a track with an amp. A voice's isn't. */
export function forGuitar(sound: SavedSound): boolean {
  return !!sound.guitar || sound.effects.amp.on || (sound.plugins ?? []).some((p) => p.amp);
}

/** A saved sound's color here: always the same one, wherever it is in the row. */
function savedColor(soundId: string): number {
  let n = 0;
  for (const ch of soundId) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return n % GUITAR_SOUNDS.length;
}

/** One sound in the row: the app's own, then the saved ones by name. */
export interface GuitarChoice {
  /** Its track, which a saved sound gets once it's picked. */
  id: string;
  name: string;
  color: number;
  /** The saved sound it is, null for one the app comes with. */
  saved: SavedSound | null;
}

export function guitarChoices(sounds: readonly SavedSound[]): GuitarChoice[] {
  return [
    ...GUITAR_SOUNDS.map((s) => ({ id: s.id, name: s.name, color: s.color, saved: null })),
    ...sortedSounds(sounds.filter(forGuitar)).map((s) => ({ id: savedTrackId(s.id), name: s.name, color: savedColor(s.id), saved: s })),
  ];
}

const statesOf = (track: Pick<Track, 'plugins'>): string => pluginsOf(track).map((p) => p.state ?? '').join('\n');

/** Whether a sound has been changed since it was picked: from how it comes, or from how it was saved. */
export function isChanged(guitar: Guitar, track: Track, sounds: readonly SavedSound[]): boolean {
  const saved = savedIdOfTrack(track.id);
  if (saved !== null) {
    const sound = sounds.find((s) => s.id === saved);
    // One deleted on another device, or not read yet: nothing to say it differs from.
    if (!sound) return false;
    const { savedAt, states } = guitar.from[track.id] ?? {};
    return savedAt === sound.savedAt && (states !== statesOf(track) || savedSoundOf(track, [sound]) === null);
  }
  const s = GUITAR_SOUNDS.find((g) => g.id === track.id);
  return !!s && (JSON.stringify(effectsOf(track)) !== JSON.stringify(s.effects) || pluginsOf(track).length > 0 || !isUsualOrder(track));
}

/** A ready-made sound put back to how it comes. A saved one is made again from its file (`savedSoundPicked`). */
export function withSoundPutBack(guitar: Guitar, trackId: string): Guitar {
  const s = GUITAR_SOUNDS.find((g) => g.id === trackId);
  if (!s) return guitar;
  const next = remembering(guitar, guitar.song.tracks.find((t) => t.id === trackId));
  return withTrack(next, trackId, { effects: s.effects, effectOrder: undefined, plugins: undefined });
}

/** Whether picking a saved sound has to make its track first: it's new here, or has been saved again since. */
export function needsMaking(guitar: Guitar, sound: SavedSound): boolean {
  const id = savedTrackId(sound.id);
  return !guitar.song.tracks.some((t) => t.id === id) || guitar.from[id]?.savedAt !== sound.savedAt;
}

/**
 * The guitar with `sound` picked on a track made from it, and its plugins' settings to copy into the guitar's own folder first.
 * The plugin standing in for the amp keeps one id across every sound (`ampPluginId`), so going from one to another with the same
 * plugin changes its settings and doesn't open it again, which takes an amp app a few seconds.
 */
export function savedSoundPicked(guitar: Guitar, sound: SavedSound, newId: () => string, now: Date): { guitar: Guitar; copies: FileCopy[] } {
  const id = savedTrackId(sound.id);
  const track = blank(id, sound.name, savedColor(sound.id));
  const ids = (sound.plugins ?? []).map((p) => (p.amp ? ampPluginId(p) : newId()));
  let next = 0;
  const { changes, copies } = withSavedSound(sound, track, '', () => ids[next++], now);
  const made: Track = { ...track, effects: changes.effects, effectOrder: changes.effectOrder, plugins: changes.plugins };
  const tracks = [...guitar.song.tracks.filter((t) => t.id !== id), made];
  return {
    guitar: { ...guitar, sound: id, song: { ...guitar.song, tracks }, from: { ...guitar.from, [id]: { savedAt: sound.savedAt, states: statesOf(made) } } },
    copies,
  };
}

/** The guitar once `track`'s sound has been saved as `sound`: the saved one is picked, and a ready-made one it was made from goes back to how it comes. */
export function soundSaved(guitar: Guitar, track: Track, sound: SavedSound): Guitar {
  const id = savedTrackId(sound.id);
  const kept: Track = { ...track, id, name: sound.name, color: savedColor(sound.id) };
  const back = track.id === id ? guitar : withSoundPutBack(guitar, track.id);
  return {
    ...back,
    sound: id,
    song: { ...back.song, tracks: [...back.song.tracks.filter((t) => t.id !== id), kept] },
    from: { ...back.from, [id]: { savedAt: sound.savedAt, states: statesOf(kept) } },
  };
}

/** The guitar without tracks whose saved sound is gone, deleted here or on another device. The first sound is picked when it was one of them. */
export function withoutDeleted(guitar: Guitar, sounds: readonly SavedSound[]): Guitar {
  const gone = guitar.song.tracks.filter((t) => savedIdOfTrack(t.id) !== null && !sounds.some((s) => s.id === savedIdOfTrack(t.id)));
  if (gone.length === 0) return guitar;
  const tracks = guitar.song.tracks.filter((t) => !gone.includes(t));
  const from = Object.fromEntries(Object.entries(guitar.from).filter(([id]) => !gone.some((t) => t.id === id)));
  return { ...gone.reduce(remembering, guitar), song: { ...guitar.song, tracks }, from, sound: tracks.some((t) => t.id === guitar.sound) ? guitar.sound : tracks[0].id };
}

/** The guitar with its saved sounds called what they're called now: one renamed here or on another device keeps its track. */
export function withNames(guitar: Guitar, sounds: readonly SavedSound[]): Guitar {
  const nameOf = (t: Track) => sounds.find((s) => savedTrackId(s.id) === t.id)?.name ?? t.name;
  if (guitar.song.tracks.every((t) => nameOf(t) === t.name)) return guitar;
  return { ...guitar, song: { ...guitar.song, tracks: guitar.song.tracks.map((t) => ({ ...t, name: nameOf(t) })) } };
}

/**
 * A new track with the guitar's sound on it, for a recording of it into a song, and the plugin settings to copy from the guitar's own
 * folder into the song's first. The recording itself is dry, as every recording is, so the sound can be changed afterward.
 */
export function trackWithGuitar(guitar: Guitar, track: Track, songKey: string, newId: () => string, now: Date): { track: Track; copies: FileCopy[] } {
  const { sound, copies: out } = soundFromTrack(pickedSound(guitar), GUITAR_SONG, 'Guitar', now);
  const { changes, copies } = withSavedSound(sound, track, songKey, newId, now);
  // Straight from one folder to the other, with no saved sound between them.
  return { track: { ...track, ...changes }, copies: copies.map((c) => ({ from: out.find((o) => o.to === c.from)!.from, to: c.to })) };
}

// ==== Its amp ====

/** The plugin a sound has in place of Tinpan's amp, or null. */
export function ampPluginOf(track: Pick<Track, 'plugins'>): TrackPlugin | null {
  return pluginsOf(track).find((p) => p.amp) ?? null;
}

/** The id a plugin standing in for the amp has in every sound: made from which plugin it is, spelled in hex since a maker's code can hold any character. */
export function ampPluginId(p: Pick<PluginInfo, 'type' | 'subtype' | 'manufacturer'>): string {
  return `amp-${[...(p.type + p.subtype + p.manufacturer)].map((ch) => ch.charCodeAt(0).toString(16)).join('')}`;
}

/** The guitar with the plugin `track` has for an amp, if any, kept to come back to. */
function remembering(guitar: Guitar, track: Track | undefined): Guitar {
  const p = track ? ampPluginOf(track) : null;
  return p ? { ...guitar, amps: [p, ...guitar.amps.filter((a) => !samePlugin(a, p))] } : guitar;
}

/** Tinpan's own amp in the picked sound, in place of a plugin. */
export function withTinpanAmp(guitar: Guitar): Guitar {
  const track = pickedSound(guitar);
  const effects = effectsOf(track);
  const bare: Track = { ...track, effects: { ...effects, amp: { ...effects.amp, on: true } }, plugins: othersOf(track) };
  const effectOrder = effectOrderOf(bare);
  return withTrack(remembering(guitar, track), track.id, { ...bare, effectOrder: isUsualOrder({ ...bare, effectOrder }) ? undefined : effectOrder });
}

/** `info`'s plugin as the picked sound's amp, set as it last was: at the very place Tinpan's amp has, which is switched off. */
export function withAmpPlugin(guitar: Guitar, info: PluginInfo): Guitar {
  const track = pickedSound(guitar);
  const effects = effectsOf(track);
  const was = remembering(guitar, track);
  const { type, subtype, manufacturer, name, maker } = info;
  const id = ampPluginId(info);
  const before = was.amps.find((a) => samePlugin(a, info));
  const plugin: TrackPlugin = { ...before, id, type, subtype, manufacturer, name, maker, on: true, amp: true };
  const others = othersOf(track) ?? [];
  const order = effectOrderOf({ ...track, plugins: others });
  order.splice(order.indexOf('amp'), 0, pluginStep(id));
  return withTrack(was, track.id, { effects: { ...effects, amp: { ...effects.amp, on: false } }, plugins: [...others, plugin], effectOrder: order });
}

/** Where the amp is among a sound's effects, Tinpan's and a plugin's: the tab shows it apart from the rest (src/ui/guitar/AmpBlock.tsx). */
export function ampSteps(track: Pick<Track, 'plugins'>): string[] {
  const plugin = ampPluginOf(track);
  return plugin ? ['amp', pluginStep(plugin.id)] : ['amp'];
}

/** The effects the tab always has a card for, on or off: what a guitar amp and its pedals usually have. */
export const GUITAR_CARDS: readonly (keyof TrackEffects)[] = ['chorus', 'tremolo', 'echo', 'reverb'];

/** What its amp is called on the tab: Tinpan's, or the plugin's own name. */
export const TINPAN_AMP = "Tinpan's amp";

function othersOf(track: Pick<Track, 'plugins'>): TrackPlugin[] | undefined {
  const others = pluginsOf(track).filter((p) => !p.amp);
  return others.length > 0 ? others : undefined;
}

// ==== What the engine is given ====

/** A track with a saved sound on it as it is, for playing something through it outside any song. */
export function trackOfSound(sound: SavedSound): Track {
  return { ...blank(savedTrackId(sound.id), sound.name, savedColor(sound.id)), effects: sound.effects, effectOrder: sound.effectOrder, plugins: sound.plugins };
}

/** How the engine plays a sound with no song round it, as `trackId`: alone, its plugins' settings files relative to their folder. */
export function soundMix(track: Track, trackId: string, song: RowSong): MixEntry {
  return { ...rowMix(song, track), trackId, gain: track.volume, pan: track.pan, plugins: nativePlugins(track) };
}

export function guitarMix(guitar: Guitar): MixEntry {
  const track = pickedSound(guitar);
  return soundMix(track, track.id, guitar.song);
}

/** The guitar's song with the plugins only remembered on a track too, so clearing out settings nothing uses (`Library.cleanPluginStates`) leaves theirs. */
export function songWithAmps(guitar: Guitar): Song {
  return guitar.amps.length > 0 ? { ...guitar.song, tracks: [...guitar.song.tracks, { ...blank(`${GUITAR_TRACK}amps`, '', 0), plugins: guitar.amps }] } : guitar.song;
}
