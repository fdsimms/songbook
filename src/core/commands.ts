import { capoOf, keyTonic, plainAccidentals, typedKey } from './chords';
import { effectsOf, withCompressionAmount } from './effects';
import { EFFECT_STEPS, STEP_LABEL, type EffectStep } from './effectOrder';
import { EFFECT_WORDS } from './effectSearch';
import { EFFECT_LINE_KINDS, lineIsOn, panLabel } from './lines';
import { fromDb, toDb } from './loudness';
import { gridRefusal, type RecordingsOnGrid } from './gridChange';
import { editSong, editTrack } from './song';
import { tempoLabel, tempoRangeText, typedTempo } from './timeline';
import type { EffectLineKind, Song, Track, TrackEffects } from './types';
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

/**
 * A track's change from an offer: its volume as a gain (`Track.volume`), its pan, or some of its effects,
 * each put over the track's effects as they are when it runs, so an undo puts back only the one it changed.
 */
export interface TrackChanges {
  track: string;
  volume?: number;
  pan?: number;
  effects?: Partial<TrackEffects>;
}

export type OfferChanges = SongChanges | TrackChanges;

/** What an offer reads of the song. */
export type OfferSong = Pick<Song, 'bpm' | 'key' | 'capo' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks'>;

/** The song with an offer's change (or its undo) made. `recordings` is what a tempo does with them (src/core/gridChange.ts). */
export function applyOffer(song: Song, changes: OfferChanges, recordings: RecordingsOnGrid, now: Date): Song {
  if (!('track' in changes)) return editSong(song, changes, now, recordings);
  const track = song.tracks.find((t) => t.id === changes.track);
  if (!track) return song;
  const { track: _id, effects, ...rest } = changes;
  return editTrack(song, track.id, { ...rest, ...(effects ? { effects: { ...effectsOf(track), ...effects } } : {}) }, now);
}

/**
 * A change typed with its value. `changes` is null for one that can't be run as typed: a value out of
 * range, one already set, or the word alone ("tempo"), which says what to type after it.
 */
export interface CommandOffer {
  id: 'tempo' | 'key' | 'capo' | 'volume' | 'effect' | 'pan';
  title: string;
  subtitle: string;
  changes: OfferChanges | null;
  /** What the row says once it has run. */
  done?: { title: string; subtitle: string };
  /** The changes that put the song back as it was when the offer was made (a tempo's is undone by reversing all it moved, src/state/songCommands.ts). */
  undo?: OfferChanges;
}

/** A key as a command takes it: a note, a sharp or flat, and "m", "min", "minor", "maj" or "major". */
const KEY = /^[A-G][#b]?\s*(?:m|min|minor|maj|major)?$/;

const has = (n: number) => `fret ${n}`;

function tempoOffer(arg: string | null, song: OfferSong): CommandOffer | null {
  if (arg === null) return { id: 'tempo', title: 'Set the tempo', subtitle: 'Type the BPM after it, e.g. tempo 92', changes: null };
  // Only a number is a tempo typed; "tempo detection" is a search.
  if (!/^\d/.test(arg)) return null;
  // Counted as the tempo field counts it: dotted quarters in 6/8.
  const bpm = typedTempo(arg, song);
  if (bpm === null) return { id: 'tempo', title: 'Set the tempo', subtitle: tempoRangeText(song), changes: null };
  const label = tempoLabel(song, bpm);
  const now = song.bpm ? tempoLabel(song) : null;
  if (bpm === song.bpm) return { id: 'tempo', title: `The tempo is already ${label}`, subtitle: 'Type another tempo to change it', changes: null };
  // Refused as Song details refuses it, when a pickup note would go before the song's start.
  const refused = gridRefusal(song, { bpm });
  if (refused) return { id: 'tempo', title: `Set the tempo to ${label}`, subtitle: refused, changes: null };
  return {
    id: 'tempo',
    title: `Set the tempo to ${label}`,
    subtitle: now ? `Now ${now}` : 'No tempo set yet',
    changes: { bpm },
    done: { title: `Tempo set to ${label}`, subtitle: now ? `Was ${now}` : 'There was no tempo before' },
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
export function trackOffers(query: string, track: OfferTrack): CommandOffer[] {
  const effect = effectOffer(query, track);
  if (effect) return [effect];
  const pan = panOffer(query, track);
  if (pan) return [pan];
  return volumeOffers(query, track);
}

/** What a track's offers read of it. */
export type OfferTrack = Pick<Track, 'id' | 'name' | 'volume' | 'pan' | 'effects' | 'panLine' | 'effectLines'>;

function volumeOffers(query: string, track: OfferTrack): CommandOffer[] {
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

/** The effects an amount can be typed for, 0% to 100% as their Amount slider shows it. */
const AMOUNT_EFFECTS: readonly EffectStep[] = ['compression', 'reverb', 'echo', 'deEsser', 'saturation', 'distortion', 'bitcrusher', 'autoWah', 'chorus', 'doubler', 'tremolo', 'phaser'];

/** What an offer refuses an amount outside the slider with. */
export const AMOUNT_RANGE = 'The amount goes from 0% to 100%.';

/** The effect a word names: its name, one of its other words, or "comp" before a value, where it can't be comping. */
function effectNamed(word: string): EffectStep | null {
  const w = word.replace(/[^a-z-]/g, '');
  if (w === 'comp') return 'compression';
  for (const effect of EFFECT_STEPS) {
    const label = STEP_LABEL[effect].toLowerCase();
    if (w === label || w === label.replace(/[^a-z]/g, '') || EFFECT_WORDS[effect].includes(w)) return effect;
  }
  return null;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * The picked track's effect as typed: "reverb off", "delay on", "compression 60", "comp 60%", "low cut on".
 * A number is the effect's Amount, and turns it on. The name alone ("compression") is a search, which
 * finds the effect itself (src/core/effectSearch.ts).
 */
function effectOffer(query: string, track: OfferTrack): CommandOffer | null {
  const q = query.trim().replace(/\s+/g, ' ').toLowerCase();
  const name = track.name.trim() || 'this track';
  const lowCut = /^(?:low ?cut|cut low rumble) (on|off)$/.exec(q);
  if (lowCut) {
    const eq = effectsOf(track).eq;
    const on = lowCut[1] === 'on';
    if (eq.lowCut === on) return { id: 'effect', title: `Cut low rumble is already ${on ? 'on' : 'off'}`, subtitle: `Type ${on ? 'off' : 'on'} to turn it ${on ? 'off' : 'on'}`, changes: null };
    const title = on ? 'Turn on Cut low rumble' : 'Turn off Cut low rumble';
    return {
      id: 'effect',
      title,
      subtitle: `In the EQ on ${name}`,
      // The low cut is part of the EQ, so turning it on turns the EQ on too, or it wouldn't be heard.
      changes: { track: track.id, effects: { eq: { ...eq, lowCut: on, on: on || eq.on } } },
      done: { title: on ? 'Cut low rumble turned on' : 'Cut low rumble turned off', subtitle: `In the EQ on ${name}` },
      undo: { track: track.id, effects: { eq } },
    };
  }
  const m = /^([a-z-]+) (on|off|\d+(?:[.,]\d+)?) ?%?$/.exec(q);
  if (!m) return null;
  const effect = effectNamed(m[1]);
  if (!effect) return null;
  const label = STEP_LABEL[effect];
  const was = effectsOf(track)[effect];
  if (m[2] === 'on' || m[2] === 'off') {
    const on = m[2] === 'on';
    if (was.on === on) return { id: 'effect', title: `${label} is already ${on ? 'on' : 'off'}`, subtitle: `Type ${on ? 'off' : 'on'} to turn it ${on ? 'off' : 'on'}`, changes: null };
    return {
      id: 'effect',
      title: `Turn ${on ? 'on' : 'off'} ${label}`,
      subtitle: `On ${name}`,
      changes: { track: track.id, effects: { [effect]: { ...was, on } } },
      done: { title: `${label} turned ${on ? 'on' : 'off'}`, subtitle: `On ${name}` },
      undo: { track: track.id, effects: { [effect]: was } },
    };
  }
  if (!AMOUNT_EFFECTS.includes(effect)) return { id: 'effect', title: `Set ${label} on ${name}`, subtitle: `${label} has no one amount to type. Type on or off, or open it to change it.`, changes: null };
  if ((EFFECT_LINE_KINDS as readonly string[]).includes(effect) && lineIsOn(track, effect as EffectLineKind)) return { id: 'effect', title: `Set ${label} on ${name}`, subtitle: `Its amount follows its line on the Tracks tab.`, changes: null };
  const typed = Number(m[2].replace(',', '.'));
  if (!(typed >= 0 && typed <= 100)) return { id: 'effect', title: `Set ${label} on ${name}`, subtitle: AMOUNT_RANGE, changes: null };
  const amount = Math.round(typed) / 100;
  const before = (was as { amount: number }).amount;
  if (was.on && Math.round(before * 100) === Math.round(amount * 100)) return { id: 'effect', title: `${label} is already at ${pct(amount)}`, subtitle: 'Type another amount to change it', changes: null };
  const next = effect === 'compression' ? { ...withCompressionAmount(effectsOf(track).compression, amount), on: true } : { ...was, amount, on: true };
  return {
    id: 'effect',
    title: was.on ? `Set ${label} to ${pct(amount)}` : `Turn on ${label} at ${pct(amount)}`,
    subtitle: was.on ? `Now ${pct(before)}` : 'Now off',
    changes: { track: track.id, effects: { [effect]: next } },
    done: { title: `${label} set to ${pct(amount)}`, subtitle: was.on ? `Was ${pct(before)}` : 'It was off' },
    undo: { track: track.id, effects: { [effect]: was } },
  };
}

/** What the pan offer refuses a typed amount outside the slider with. */
export const PAN_RANGE = 'Left and right goes from 100% left to 100% right.';

/** The picked track's left and right as typed: "pan left 20", "pan 30 right", "pan center". */
function panOffer(query: string, track: OfferTrack): CommandOffer | null {
  const q = query.trim().replace(/\s+/g, ' ').toLowerCase();
  const m = /^pan(?: (?:to|at))?(?: (.+?))?$/.exec(q);
  if (!m) return null;
  const name = track.name.trim() || 'this track';
  const arg = m[1];
  if (arg === undefined) return { id: 'pan', title: `Set left and right on ${name}`, subtitle: 'Type the side after it, e.g. pan left 20', changes: null };
  let pan: number;
  if (/^(?:center|centre|middle|0%?)$/.test(arg)) pan = 0;
  else {
    const side = /^(left|right) (\d+) ?%?$/.exec(arg) ?? /^(\d+) ?%? (left|right)$/.exec(arg);
    if (!side) return /^(?:left|right|\d)/.test(arg) ? { id: 'pan', title: `Set left and right on ${name}`, subtitle: 'Type the side and how far, e.g. pan left 20', changes: null } : null;
    const [dir, n] = /^\d/.test(side[1]) ? [side[2], Number(side[1])] : [side[1], Number(side[2])];
    if (n > 100) return { id: 'pan', title: `Set left and right on ${name}`, subtitle: PAN_RANGE, changes: null };
    pan = (dir === 'left' ? -n : n) / 100;
  }
  if (lineIsOn(track, 'pan')) return { id: 'pan', title: `Set left and right on ${name}`, subtitle: 'It follows its line on the Tracks tab.', changes: null };
  if (panLabel(pan) === panLabel(track.pan)) return { id: 'pan', title: `${name} is already at ${panLabel(pan)}`, subtitle: 'Type another side to change it', changes: null };
  return {
    id: 'pan',
    title: `Set ${name} to ${panLabel(pan)}`,
    subtitle: `Now ${panLabel(track.pan)}`,
    changes: { track: track.id, pan },
    done: { title: `${name} set to ${panLabel(pan)}`, subtitle: `Was ${panLabel(track.pan)}` },
    undo: { track: track.id, pan: track.pan },
  };
}

/** How far Shift-Left and Shift-Right move an effect's Amount in its docked card (src/ui/song/EffectPanel.tsx). */
export const NUDGE = 0.05;

/**
 * A track's effects with one effect's Amount moved by `by` and kept between 0 and 1, on the same terms
 * as a typed amount: only an effect with one Amount, only while it's on, and not while a line sets it.
 * Null when it can't move.
 */
export function nudgedEffects(track: Pick<Track, 'effects' | 'effectLines'>, effect: EffectStep, by: number): TrackEffects | null {
  const effects = effectsOf(track);
  const was = effects[effect];
  if (!AMOUNT_EFFECTS.includes(effect) || !was.on) return null;
  if ((EFFECT_LINE_KINDS as readonly string[]).includes(effect) && lineIsOn(track, effect as EffectLineKind)) return null;
  const before = (was as { amount: number }).amount;
  const amount = Math.round(Math.min(1, Math.max(0, before + by)) * 100) / 100;
  if (amount === before) return null;
  return { ...effects, [effect]: effect === 'compression' ? withCompressionAmount(effects.compression, amount) : { ...was, amount } };
}
