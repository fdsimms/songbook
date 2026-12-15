import { heardOrder, type EffectStep } from './effectOrder';
import { groupOf, layerRows } from './groups';
import { echoSendHeard, lineIsOn, sendHeard, sendLabel } from './lines';
import { echoSendOf } from './songEcho';
import { sendOf } from './songReverb';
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
  effect: EffectStep | null;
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
  from: ReturnSender[];
}

export interface WholeMixStrip {
  kind: 'wholeMix';
  /** What's on, in the order it plays (`wholeMixOn`). */
  effects: string[];
}

export type MixerStrip = TrackStrip | ReturnStrip | WholeMixStrip;

/** What a track's strip names as on: its effects and plugins in the order they play, then pitch correction, which is done to the recording first. */
export function stripEffects(track: Track): StripEffect[] {
  const heard = heardOrder(track).map((s): StripEffect => ({ name: s.name, effect: s.kind === 'effect' ? s.effect : null }));
  return track.tune?.on ? [{ name: 'Pitch correction', effect: null }, ...heard] : heard;
}

/**
 * Every strip, in order: the tracks as the timeline lists them (a group, then its tracks, `layerRows`),
 * then the song reverb, the song echo and the whole mix. With no tracks there's nothing to mix, so no strips.
 */
export function mixerStrips(song: Pick<Song, 'tracks' | 'wholeMix'>): MixerStrip[] {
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
  return [...tracks, { kind: 'songReverb', from: reverbFrom }, { kind: 'songEcho', from: echoFrom }, { kind: 'wholeMix', effects: wholeMixOn(song) }];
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
