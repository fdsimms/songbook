import { capoOf, keyTonic, plainAccidentals, typedKey } from './chords';
import { fromDb, toDb } from './loudness';
import { editSong, editTrack } from './song';
import { TEMPO_RANGE, typedBpm } from './timeline';
import type { Song, Track } from './types';
import { dbChangeLabel, LEAST_VOLUME_DB, MOST_VOLUME_DB, volumeLabel } from './volume';

/**
 * Spotlight's commands (src/core/spotlight.ts). A screen offers what it can do while it shows (the song
 * screen: play, record a take, the tuner; anywhere: New song, Record an idea), found by their names and
 * other words like any other result. Running one is the screen's business (src/state/commands.ts).
 *
 * Inside a song, a search can also be a change with a value: "tempo 92", "key Am", "capo 3". Those are
 * offers (`songOffers`): nothing changes until the row is tapped, and once it has, the row says what
 * changed and what it was, with Undo (`CommandOffer.done`, `CommandOffer.undo`). An offer that can't be
 * run (a tempo the metronome doesn't take, a fret past 11) is still shown, with the reason, so a typed
 * value is never dropped without saying so. With a track picked on the Tracks tab, "volume -6" is an
 * offer for that track (`trackOffers`).
 */

/** A key a command also answers to, as the screen registers it with `useKeyCommands`. */
export interface CommandKey {
  input: string;
  modifiers?: ('command' | 'shift' | 'option' | 'control')[];
  /** The shortcut's own title, so the badge only shows while that key still does this (src/state/commands.ts). */
  title: string;
}

/** A command as Spotlight finds and shows it. */
export interface CommandSpec {
  /** Unique among the commands showing at once. */
  id: string;
  title: string;
  subtitle?: string;
  /** Other words someone might search for it by. */
  keywords: readonly string[];
  key?: CommandKey;
  /**
   * What it acts on, when that's one thing on the screen (the track picked on the Tracks tab): its
   * heading, and it's shown as soon as the sheet opens, before anything is typed.
   */
  context?: string;
  /** It changes something on the screen under the sheet (mutes a track), so the sheet stays open to show it. */
  stays?: boolean;
}

/** The fields an offer changes. */
export type SongChanges = Partial<Pick<Song, 'bpm' | 'key' | 'capo'>>;

/** A track's volume set from an offer, as a gain (`Track.volume`). */
export interface TrackChanges {
  track: string;
  volume: number;
}

export type OfferChanges = SongChanges | TrackChanges;

/** What an offer reads of the song. */
export type OfferSong = Pick<Song, 'bpm' | 'key' | 'capo'>;

/** The song with an offer's change (or its undo) made. */
export function applyOffer(song: Song, changes: OfferChanges, now: Date): Song {
  return 'track' in changes ? editTrack(song, changes.track, { volume: changes.volume }, now) : editSong(song, changes, now);
}

/**
 * A change typed with its value. `changes` is null for one that can't be run as typed: a value out of
 * range, one already set, or the word alone ("tempo"), which says what to type after it.
 */
export interface CommandOffer {
  id: 'tempo' | 'key' | 'capo' | 'volume';
  title: string;
  subtitle: string;
  changes: OfferChanges | null;
  /** What the row says once it has run. */
  done?: { title: string; subtitle: string };
  /** The changes that put the song back as it was when the offer was made. */
  undo?: OfferChanges;
}

/** A key as a command takes it: a note, a sharp or flat, and "m", "min", "minor", "maj" or "major". */
const KEY = /^[A-G][#b]?\s*(?:m|min|minor|maj|major)?$/;

const has = (n: number) => `fret ${n}`;

function tempoOffer(arg: string | null, song: OfferSong): CommandOffer | null {
  if (arg === null) return { id: 'tempo', title: 'Set the tempo', subtitle: 'Type the BPM after it, e.g. tempo 92', changes: null };
  // Only a number is a tempo typed; "tempo detection" is a search.
  if (!/^\d/.test(arg)) return null;
  const bpm = typedBpm(arg);
  if (bpm === null) return { id: 'tempo', title: 'Set the tempo', subtitle: TEMPO_RANGE, changes: null };
  if (bpm === song.bpm) return { id: 'tempo', title: `The tempo is already ${bpm} BPM`, subtitle: 'Type another tempo to change it', changes: null };
  return {
    id: 'tempo',
    title: `Set the tempo to ${bpm} BPM`,
    subtitle: song.bpm ? `Now ${song.bpm} BPM` : 'No tempo set yet',
    changes: { bpm },
    done: { title: `Tempo set to ${bpm} BPM`, subtitle: song.bpm ? `Was ${song.bpm} BPM` : 'There was no tempo before' },
    undo: { bpm: song.bpm },
  };
}

function keyOffer(arg: string | null, song: OfferSong): CommandOffer | null {
  if (arg === null) return { id: 'key', title: 'Set the key', subtitle: 'Type the key after it, e.g. key Am', changes: null };
  // A key is its note, then a sharp or flat, "m" or the rest of the word; "key commands" is a search.
  if (!/^[a-g](?:[#b♯♭m ]|$)/i.test(arg)) return null;
  const key = plainAccidentals(typedKey(arg.trim()));
  if (!KEY.test(key) || keyTonic(key) === null) return { id: 'key', title: 'Set the key', subtitle: `"${arg.trim()}" isn't a key. e.g. G, Am or Bb`, changes: null };
  const now = song.key.trim();
  if (key === now) return { id: 'key', title: `The key is already ${key}`, subtitle: 'Type another key to change it', changes: null };
  return {
    id: 'key',
    title: `Set the key to ${key}`,
    subtitle: now ? `Now in ${now}` : 'No key set yet',
    changes: { key },
    done: { title: `Key set to ${key}`, subtitle: now ? `Was ${now}` : 'There was no key before' },
    undo: { key: song.key },
  };
}

function capoOffer(arg: string | null, song: OfferSong): CommandOffer | null {
  const now = capoOf(song.capo);
  if (arg === null) return { id: 'capo', title: 'Put a capo on', subtitle: 'Type the fret after it, e.g. capo 3', changes: null };
  const off = /^(?:off|none|0)$/.test(arg);
  if (!off && !/^\d/.test(arg)) return null;
  const fret = off ? 0 : /^\d+$/.test(arg) ? Number(arg) : NaN;
  if (!(fret >= 0 && fret <= 11)) return { id: 'capo', title: 'Put a capo on', subtitle: 'A capo goes on frets 1 to 11', changes: null };
  if (fret === now) return { id: 'capo', title: fret === 0 ? "There's no capo on" : `The capo is already on ${has(fret)}`, subtitle: 'Type another fret to change it', changes: null };
  const was = now > 0 ? `Was on ${has(now)}` : 'There was no capo before';
  if (fret === 0)
    return { id: 'capo', title: 'Take the capo off', subtitle: `Now on ${has(now)}`, changes: { capo: undefined }, done: { title: 'Capo taken off', subtitle: was }, undo: { capo: song.capo } };
  return {
    id: 'capo',
    title: `Put the capo on ${has(fret)}`,
    subtitle: now > 0 ? `Now on ${has(now)}` : 'No capo now',
    changes: { capo: fret },
    done: { title: `Capo on ${has(fret)}`, subtitle: was },
    undo: { capo: song.capo },
  };
}

/**
 * The change a search asks for, as an offer, or none: "tempo 92", "92 bpm", "bpm to 92", "key Am",
 * "key of F#", "capo 3", "capo on fret 3", "capo off", "no capo". The word alone ("tempo") is an offer
 * that can't run yet and says what to type after it. Other words after one ("key commands") are a search.
 */
export function songOffers(query: string, song: OfferSong): CommandOffer[] {
  const offer = songOffer(query, song);
  return offer ? [offer] : [];
}

function songOffer(query: string, song: OfferSong): CommandOffer | null {
  const q = query.trim().replace(/\s+/g, ' ');
  const lower = q.toLowerCase();
  let m: RegExpExecArray | null;
  if ((m = /^(?:tempo|bpm)(?: (?:to|at|of|is))?(?: (.+?))?(?: ?bpm)?$/.exec(lower))) return tempoOffer(m[1] ?? null, song);
  if ((m = /^(\d+(?:[.,]\d+)?) ?bpm$/.exec(lower))) return tempoOffer(m[1], song);
  // The key keeps its case as typed: "Bb" and "bb" are both B flat, but "BB" isn't a key.
  if ((m = /^key(?: (?:of|to|in|is))?(?: (.+))?$/i.exec(q))) return keyOffer(m[1] ?? null, song);
  if (/^(?:no capo|remove (?:the )?capo|take (?:the )?capo off)$/.test(lower)) return capoOffer('off', song);
  if ((m = /^capo(?: (?:on|to|at))?(?: fret)?(?: (.+))?$/.exec(lower))) return capoOffer(m[1] ?? null, song);
  return null;
}

/** What the volume offer refuses a level outside the slider with. */
export const VOLUME_RANGE = `The volume goes from ${LEAST_VOLUME_DB} dB to +${MOST_VOLUME_DB} dB.`;

/**
 * The picked track's volume as typed: "volume -6", "vol +3 dB", "volume to 0". The word alone says what
 * to type after it; other words after it ("volume line") are a search.
 */
export function trackOffers(query: string, track: Pick<Track, 'id' | 'name' | 'volume'>): CommandOffer[] {
  const m = /^(?:volume|vol)(?: (?:to|at))?(?: (.+?))?(?: ?db)?$/.exec(query.trim().replace(/\s+/g, ' ').toLowerCase());
  if (!m) return [];
  const name = track.name.trim() || 'this track';
  const arg = m[1]?.replace('\u2212', '-');
  if (arg === undefined) return [{ id: 'volume', title: `Set the volume of ${name}`, subtitle: 'Type the dB after it, e.g. volume -6', changes: null }];
  if (!/^[-+]?\d/.test(arg)) return [];
  const typed = Number(arg.replace(',', '.'));
  if (!Number.isFinite(typed) || typed < LEAST_VOLUME_DB || typed > MOST_VOLUME_DB) return [{ id: 'volume', title: `Set the volume of ${name}`, subtitle: VOLUME_RANGE, changes: null }];
  const db = Math.round(typed * 10) / 10;
  const now = volumeLabel(track.volume);
  if (track.volume > 0 && Math.round(toDb(track.volume) * 10) / 10 === db) return [{ id: 'volume', title: `${name} is already at ${dbChangeLabel(db)}`, subtitle: 'Type another level to change it', changes: null }];
  return [
    {
      id: 'volume',
      title: `Set ${name} to ${dbChangeLabel(db)}`,
      subtitle: `Now ${now}`,
      // 0 dB is the take as recorded, exactly, as the slider snaps to it.
      changes: { track: track.id, volume: db === 0 ? 1 : fromDb(db) },
      done: { title: `${name} set to ${dbChangeLabel(db)}`, subtitle: `Was ${now}` },
      undo: { track: track.id, volume: track.volume },
    },
  ];
}
