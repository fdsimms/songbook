import { samePlugin, type PluginInfo, type PluginStatus } from './plugins';
import { voiceOf } from './noteTrack';
import { SYNTH_VOICE_LABEL, type SynthVoice } from './synth';
import type { Note, Song, Track, TrackPlugin } from './types';

/**
 * Instruments from other apps: Audio Units that play notes (a synth, an electric piano), for a Keys track to
 * play on in place of one of Tinpan's own synth sounds. The same kind of plugin as the effects in
 * plugins.ts, and kept the same way (`TrackPlugin`, its settings a file in the song's `plugins/`), but it
 * makes the track's sound rather than changing it, so it's on the notes (`NoteTrack.instrument`) and there is
 * one at a time.
 *
 * A Keys track is heard two ways and an instrument does both: live, while a keyboard is open (the engine
 * holds one of it open, wired where its own synth goes), and as the track's sound, its notes played through a
 * copy of it into a file (`Instrument.swift`), which src/core/noteSound.ts places like any other. So a song
 * still plays on a device the instrument isn't on: only a change to the notes needs it.
 *
 * A Drums track's beats play on one the same way (`Drums.instrument`), each row a note of it (src/core/drumRows.ts).
 *
 * What's decided here: which installed ones are offered, what's sent to one to play the notes
 * (`instrumentEvents`), how long it rings, what's played while its controls are open (`auditionPhrase`), and
 * what the track says when it can't be heard here.
 */

/** Audio Units that play notes ("music devices"). */
const INSTRUMENT_TYPE = 'aumu';

const APPLE = 'appl';
/** Tinpan's own live synth (Synth.swift), which iOS lists as an instrument too. */
const TINPAN = 'Tinp';

/** How long after the last note the sound goes on, in seconds: how long an instrument rings (a long release, a reverb of its own) isn't known before it's played. */
export const INSTRUMENT_TAIL = 4;

/** Where an instrument's sound starts to be rounded off (to `SOFT_TOP`, src/core/noteSound.ts), so one that goes over full scale isn't clipped in the file. High, since an instrument's level is its maker's. */
export const INSTRUMENT_KNEE = 0.9;

/** The instruments offered for a Keys track, from what's installed: not Apple's or Tinpan's, each once, by name. */
export function instrumentChoices(installed: readonly PluginInfo[]): PluginInfo[] {
  const out: PluginInfo[] = [];
  for (const p of installed) {
    if (p.type !== INSTRUMENT_TYPE || p.manufacturer === APPLE || p.manufacturer === TINPAN) continue;
    if (!out.some((o) => samePlugin(o, p))) out.push(p);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.maker.localeCompare(b.maker, undefined, { sensitivity: 'base' }));
}

/** What the list says when there are none. */
export const NO_INSTRUMENTS = 'No instruments from other apps are installed. Synths and pianos from the App Store that work in GarageBand show up here.';

/** The instrument a Keys track's notes or a Drums track's beats play on, or null when they play on Tinpan's own sounds. */
export function instrumentOf(track: Partial<Pick<Track, 'notes' | 'drums'>> | undefined): TrackPlugin | null {
  const p = track?.notes?.instrument ?? track?.drums?.instrument;
  return p?.on ? p : null;
}

/** What a Keys track's notes, and the keys played live on it, sound like: `instrument`, or `voice` while that's null or can't be used here. */
export interface KeysSound {
  /** Null on a Drums track, whose own kit isn't the live synth's: its pads play it themselves (src/state/drumAudio.ts). */
  voice: SynthVoice | null;
  instrument: TrackPlugin | null;
}

export function keysSoundOf(track: Partial<Pick<Track, 'notes' | 'drums'>> | undefined): KeysSound {
  return { voice: track?.drums ? null : voiceOf({ notes: track?.notes }), instrument: instrumentOf(track) };
}

/** What Tinpan's own drum sounds are called where a sound is picked. */
export const KIT_NAME = 'Tinpan kit';

/** The name of the sound a Keys or Drums track plays on: another app's, or one of Tinpan's. */
export function soundNameOf(track: Pick<Track, 'notes' | 'drums'>): string {
  return instrumentOf(track)?.name ?? (track.drums ? KIT_NAME : SYNTH_VOICE_LABEL[voiceOf(track)]);
}

/**
 * `info` as a track's instrument, in place of `kept`, the one its notes hold now. The same one comes back
 * as it was left, settings and all: picking one of Tinpan's sounds only switches it off (`setNoteVoice`), so
 * the two can be compared.
 */
export function asInstrument(info: PluginInfo, kept: TrackPlugin | undefined, id: string): TrackPlugin {
  if (kept && samePlugin(kept, info)) return { ...kept, on: true };
  const { type, subtype, manufacturer, name, maker } = info;
  return { id, type, subtype, manufacturer, name, maker, on: true };
}

/** Puts a note track on `instrument`. The sound of Tinpan's it had is kept under it, for a device that hasn't got the instrument to play live on. */
export function setNoteInstrument(song: Song, trackId: string, instrument: TrackPlugin, now: Date): Song {
  return editInstrument(song, trackId, () => instrument, now);
}

/** Changes a Keys or Drums track's instrument (its settings, its preset), as the track has it when this runs. */
export function editInstrument(song: Song, trackId: string, fn: (now: TrackPlugin | undefined) => TrackPlugin | undefined, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  const holds = track?.notes ?? track?.drums;
  if (!track || !holds) return song;
  const next = fn(holds.instrument);
  if (!next || JSON.stringify(next) === JSON.stringify(holds.instrument)) return song;
  const changed: Pick<Track, 'notes' | 'drums'> = track.notes ? { notes: { ...track.notes, instrument: next } } : { drums: { ...track.drums!, instrument: next } };
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, ...changed } : t)), updatedAt: now.toISOString() };
}

/**
 * The instrument picked in the Sound list as the track has it now: its settings can be changed in the list too, and
 * going on with the ones it was picked with would put those back on the keys. `picked` itself until the track is on it.
 */
export function pickedNow(picked: TrackPlugin | null, onTrack: TrackPlugin | null): TrackPlugin | null {
  return picked && onTrack?.id === picked.id ? onTrack : picked;
}

/**
 * Whether what happened between `was` and `now` is that a preset was picked, which the Sound list plays a note on as
 * it does for a sound: not settings saved as a preset (they sound the same), or its controls closed as they were.
 */
export function presetPicked(was: TrackPlugin | null, now: TrackPlugin | null): boolean {
  return !!was && !!now?.preset && was.id === now.id && was.state !== now.state && was.preset !== now.preset;
}

/** Exactly how an instrument sounds, as far as the song knows: which it is and its settings (a new file each time they change). */
export function instrumentKey(p: Pick<TrackPlugin, 'type' | 'subtype' | 'manufacturer' | 'state'>): string {
  return `${p.type}|${p.subtype}|${p.manufacturer}|${p.state ?? ''}`;
}

const NOTE_ON = 0x90;
const NOTE_OFF = 0x80;

/**
 * The MIDI that plays `notes`, as the engine takes it: for each message its time in seconds, its status, the
 * pitch and the velocity, one after another, in time order. A note still held when the same key is struck
 * again is let go first, and its own end is dropped, so it can't cut the second one short. Where one note
 * ends as another starts, the end comes first.
 */
export function instrumentEvents(notes: readonly Note[]): number[] {
  const events: [number, number, number, number][] = [];
  const last = new Map<number, Note>();
  const end = (n: Note, at: number) => events.push([at, NOTE_OFF, n.pitch, 0]);
  for (const n of [...notes].sort((a, b) => a.start - b.start)) {
    const before = last.get(n.pitch);
    // The same key at the same moment twice is one note, the first of them.
    if (before && before.start === n.start) continue;
    if (before) end(before, Math.min(before.start + before.length, n.start));
    events.push([n.start, NOTE_ON, n.pitch, Math.round(Math.min(127, Math.max(1, n.velocity)))]);
    last.set(n.pitch, n);
  }
  for (const n of last.values()) end(n, n.start + n.length);
  return events.sort((a, b) => a[0] - b[0] || a[1] - b[1]).flat();
}

/** One note of what's played over and over while an instrument's controls are open. */
export interface PhraseNote {
  pitch: number;
  velocity: number;
  /** Seconds from the start of the phrase. */
  start: number;
  length: number;
}

/** The longest stretch of the track's notes that's played over and over. */
const PHRASE_SECONDS = 8;

/** A silence before the phrase comes round again. */
const PHRASE_GAP = 0.6;

/**
 * What Play plays while an instrument's controls are open: the track's own first notes, over and over, so a
 * knob is heard as it's turned (the song plays the sound as it was before). Middle C for a track with no
 * notes yet. `seconds` is when it comes round again.
 */
export function auditionPhrase(notes: readonly Note[]): { notes: PhraseNote[]; seconds: number } {
  if (notes.length === 0) return { notes: [{ pitch: 60, velocity: 96, start: 0, length: 1 }], seconds: 1 + PHRASE_GAP };
  const from = Math.min(...notes.map((n) => n.start));
  const out = notes
    .filter((n) => n.start - from < PHRASE_SECONDS)
    .map((n) => ({ pitch: n.pitch, velocity: n.velocity, start: n.start - from, length: Math.min(n.length, PHRASE_SECONDS - (n.start - from)) }));
  return { notes: out, seconds: Math.max(...out.map((n) => n.start + n.length)) + PHRASE_GAP };
}

/** What a Keys or Drums track's Sound says when its instrument can't be used here; `device` is what this device is called and `plays` what the track plays on it. Null when it can. */
export function instrumentNotice(instrument: Pick<TrackPlugin, 'name'>, status: PluginStatus, device: string, plays: 'notes' | 'beats'): string | null {
  switch (status.kind) {
    case 'missing':
      return `${instrument.name} isn't installed on this ${device}. The track plays as it last sounded. To hear changes to its ${plays}, install ${instrument.name} or pick another sound.`;
    case 'failed':
      return `Couldn't open ${instrument.name}. The track plays as it last sounded.${status.reason ? ` ${status.reason}` : ''}`;
    default:
      return null;
  }
}

/** What the live keyboard says when its keys play one of Tinpan's sounds (`voice`, its name) in the instrument's place, or null. */
export function liveInstrumentNotice(instrument: Pick<TrackPlugin, 'name'>, status: PluginStatus, voice: string, device: string): string | null {
  if (status.kind === 'missing') return `${instrument.name} isn't installed on this ${device}, so the keys play ${voice}.`;
  if (status.kind === 'failed') return `Couldn't open ${instrument.name}, so the keys play ${voice}.${status.reason ? ` ${status.reason}` : ''}`;
  return null;
}
