import { heardOrder, type ControlStep } from './effectOrder';
import { groupOf, layerRows } from './groups';
import { echoSendHeard, lineIsOn, sendHeard, sendLabel } from './lines';
import { echoTimeLabel, REVERB_LABEL, repeatsName, reverbLengthLabel } from './effects';
import { echoSendOf, songEchoOf } from './songEcho';
import { sendOf, songReverbOf } from './songReverb';
import { REAL_ROOM, heardRoom } from './realRoom';
import { beatUnitOf } from './timeSignature';
import type { Settings, Song, Track } from './types';
import { wholeMixOn } from './wholeMix';

/**
 * The mixer on the Tracks tab (src/ui/song/Mixer.tsx): one strip per track, side by side, then the song
 * reverb, the song echo and the whole mix. A strip's controls make the same edits as the track's header
 * and panel, so undo and mix versions work the same; this decides what each strip shows and in what order.
 */

/** An effect named on a track's strip, and what a tap on it opens: that effect alone, or the track's panel. */
export interface StripEffect {
  name: string;
  /** An effect of the app's own opens alone (`EffectPanel`); a plugin or pitch correction opens the track's panel. */
  effect: ControlStep | null;
}

/** A track's strip. `index` is its place in `Song.tracks`, which its color goes by, as on the timeline. */
export interface TrackStrip {
  kind: 'track';
  track: Track;
  index: number;
  /** The group it plays through, if any. */
  group: Track | null;
  effects: StripEffect[];
}

/** A track sending to the song reverb or song echo, and how much: its send, or "Follows the line" while its line is on. */
export interface ReturnSender {
  id: string;
  name: string;
  amount: string;
}

export interface ReturnStrip {
  kind: 'songReverb' | 'songEcho';
  /** Its switch (`SongReverb.on`, `SongEcho.on`): off, it's silent and keeps its settings and every send. */
  on: boolean;
  /** What it's set to, a line each: Off first while it's off. */
  settings: string[];
  from: ReturnSender[];
}

export interface WholeMixStrip {
  kind: 'wholeMix';
  /** What's on, in the order it plays (`wholeMixOn`). */
  effects: string[];
}

export type MixerStrip = TrackStrip | ReturnStrip | WholeMixStrip;

/** What a track's strip names as on: its effects and plugins in the order they play, after pitch correction and Real room, which are done to the recording first. */
export function stripEffects(track: Track): StripEffect[] {
  const heard = heardOrder(track).map((s): StripEffect => ({ name: s.name, effect: s.kind === 'effect' ? s.effect : null }));
  const tune: StripEffect[] = track.tune?.on ? [{ name: 'Pitch correction', effect: null }] : [];
  const room: StripEffect[] = heardRoom(track) ? [{ name: REAL_ROOM, effect: 'room' }] : [];
  return [...tune, ...room, ...heard];
}

/**
 * Every strip, in order: the tracks as the timeline lists them (a group, then its tracks, `layerRows`),
 * then the song reverb, the song echo and the whole mix. With no tracks there's nothing to mix, so no strips.
 */
export function mixerStrips(song: Pick<Song, 'tracks' | 'wholeMix' | 'songReverb' | 'songEcho' | 'bpm' | 'beatsPerBar' | 'beatUnit'>): MixerStrip[] {
  if (song.tracks.length === 0) return [];
  const tracks: MixerStrip[] = layerRows(song.tracks).map((track) => ({
    kind: 'track',
    track,
    index: song.tracks.indexOf(track),
    group: groupOf(song.tracks, track),
    effects: stripEffects(track),
  }));
  // A reference (a cover's original recording) never goes into a mix, so it sends nothing.
  const senders = song.tracks.filter((t) => !t.reference);
  const reverbFrom = senders.filter(sendHeard).map((t) => ({ id: t.id, name: t.name, amount: lineIsOn(t, 'send') ? 'Follows the line' : sendLabel(sendOf(t)) }));
  const echoFrom = senders.filter(echoSendHeard).map((t) => ({ id: t.id, name: t.name, amount: lineIsOn(t, 'echoSend') ? 'Follows the line' : sendLabel(echoSendOf(t)) }));
  const reverb = songReverbOf(song);
  const echo = songEchoOf(song);
  const off = (on: boolean, settings: string[]) => (on ? settings : ['Off', ...settings]);
  return [
    ...tracks,
    { kind: 'songReverb', on: reverb.on, settings: off(reverb.on, [REVERB_LABEL[reverb.kind], reverbLengthLabel(reverb.length)]), from: reverbFrom },
    { kind: 'songEcho', on: echo.on, settings: off(echo.on, [echoTimeLabel(echo.beats, song.bpm, beatUnitOf(song)), repeatsName(echo.repeats)]), from: echoFrom },
    { kind: 'wholeMix', effects: wholeMixOn(song) },
  ];
}

type TracksView = Settings['tracksView'];

/** What's shown only in the mixer: the song reverb, song echo and whole mix strips, and the buttons above them. */
const MIXER_ONLY = ['songReverb', 'songEcho', 'wholeMix', 'compare', 'mixVersions', 'mixCheck'];
/** What's shown only on the timeline: clips, sections, and inserting or deleting bars. */
const TIMELINE_ONLY = ['clip', 'clips', 'section', 'bars'];

/**
 * The Tracks tab's view (`Settings.tracksView`) for opening `kind` (Layers' selection, or Spotlight's pick):
 * the one that shows it, or the view it's in when both do (a track, its effects, merging it).
 */
export function tracksViewFor(kind: string, view: TracksView): TracksView {
  if (MIXER_ONLY.includes(kind)) return 'mixer';
  if (TIMELINE_ONLY.includes(kind)) return 'timeline';
  return view;
}
