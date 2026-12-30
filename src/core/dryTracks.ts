import { rowHasEffects } from './drumEffects';
import { soundLabel } from './drumRows';
import { drumPlan, drumsRefusal, renderDrums, type DrumPlan } from './drums';
import { fadeCurve } from './fadeShape';
import { layerRows } from './groups';
import { instrumentOf } from './instruments';
import { isMadeTrack, rebindMade } from './madeClips';
import { stemName } from './mixdown';
import { notePlan, notesRefusal, renderNotes, type NotePlan } from './noteSound';
import { nativeBeat } from './songBeat';
import { OUTPUT_RATE } from './synth';
import { fadesOf } from './timeline';
import type { Clip, Song } from './types';

/**
 * A song's Keys and Drums tracks as sound without the engine, so any computer can make them (mcp/src/wav.ts, `npm
 * run wav`): the same samples the app makes for each track, from the song's start, playing where the track's clips do.
 * Nothing else is in them. Recordings, effects, volume, pan and the mix are the engine's, and so are another app's
 * instruments and the person's own drum sounds, which are files it decodes; `dryTracks` says which the song has.
 */

export interface DryTrack {
  /** The file's name, without its extension, as a stem's (`stemName`). */
  name: string;
  /** The stretches of the sound the song plays, with their fades. */
  clips: Clip[];
  plan: { kind: 'keys'; keys: NotePlan } | { kind: 'drums'; drums: DrumPlan };
}

const list = (names: readonly string[]): string => names.join(', ');

/** The tracks that can be made, in the order the Tracks tab shows them, and what's left out, a line each. */
export function dryTracks(song: Song): { tracks: DryTrack[]; leftOut: string[] } {
  const tracks: DryTrack[] = [];
  const leftOut: string[] = [];
  const recordings: string[] = [];
  const muted: string[] = [];
  for (const t of layerRows(song.tracks)) {
    if (!isMadeTrack(t)) {
      if (!t.isGroup && t.clips.length > 0) recordings.push(t.name);
      continue;
    }
    const app = instrumentOf(t);
    if (app) {
      leftOut.push(`${t.name} is left out. It plays on ${app.name}, an instrument from another app.`);
      continue;
    }
    const keys = t.notes ? notePlan(t, nativeBeat(song)) : null;
    const drums = t.drums ? drumPlan(song, t) : null;
    const own = drums ? [...new Set(drums.hits.map((h) => h.sound))].filter((s) => drums.rows[s]?.sample) : [];
    if (drums && drums.bass.length === 0 && drums.hits.every((h) => own.includes(h.sound))) {
      leftOut.push(own.length > 0 ? `${t.name} is left out. It only plays your own sounds.` : `${t.name} is left out. It has no beats.`);
      continue;
    }
    if (!keys && !drums) {
      const why = (t.notes ? notesRefusal(t) : drumsRefusal(song)) ?? 'It has no notes.';
      leftOut.push(`${t.name} is left out. ${why}`);
      continue;
    }
    if (own.length > 0) leftOut.push(`${t.name} plays without your own sounds: ${list(own.map((s) => soundLabel(t.drums!, s)))}.`);
    const wet = drums ? [...new Set(drums.hits.map((h) => h.sound))].filter((s) => !own.includes(s) && rowHasEffects(drums.rows[s])) : [];
    if (wet.length > 0) leftOut.push(`${t.name} plays without the effects on: ${list(wet.map((s) => soundLabel(t.drums!, s)))}.`);
    if (t.muted) muted.push(t.name);
    tracks.push({
      name: stemName(song.title, tracks.length + 1, t.name),
      // The clips as they'd be once the app made this sound, in case it hasn't since the last change.
      clips: rebindMade(song, t, 'dry', keys ? keys.seconds : drums!.played),
      plan: keys ? { kind: 'keys', keys } : { kind: 'drums', drums: drums! },
    });
  }
  if (recordings.length > 0) leftOut.push(`Recordings are left out: ${list(recordings)}.`);
  if (muted.length > 0) leftOut.push(`Muted in the song, but written all the same: ${list(muted)}.`);
  if (tracks.length > 0) leftOut.push('Effects, volume and pan from the song are left out.');
  return { tracks, leftOut };
}

/** The track's samples at `rate`, one channel or two, from the song's start to the end of its last clip. */
export function renderDry(track: DryTrack, rate = OUTPUT_RATE): Float32Array[] {
  const { plan } = track;
  let sound: Float32Array[];
  if (plan.kind === 'keys') sound = [finish(renderNotes(plan.keys.notes, plan.keys.voice, plan.keys.seconds, rate))];
  else {
    // Only the song's own bars: the app's file runs on past them for a recording made over the end.
    const { hits, bass, bassSound, played, rows } = plan.drums;
    const before = <T extends { at: number }>(all: readonly T[]) => all.filter((x) => x.at < played);
    sound = finish(renderDrums(before(hits), before(bass), bassSound, played, rate, { rows, samples: new Map() }));
  }
  const frames = Math.round(Math.max(...track.clips.map((c) => c.start + c.length)) * rate);
  return sound.map((channel) => throughClips(channel, track.clips, frames, rate));
}

function finish<T>(render: Generator<number, T>): T {
  for (;;) {
    const step = render.next();
    if (step.done) return step.value;
  }
}

/** Silence but where a clip plays, with the clip's fades. */
function throughClips(sound: Float32Array, clips: readonly Clip[], frames: number, rate: number): Float32Array {
  const out = new Float32Array(Math.min(frames, sound.length));
  for (const c of clips) {
    const { fadeIn, fadeOut } = fadesOf(c);
    const from = Math.round(c.start * rate);
    const to = Math.min(out.length, Math.round((c.start + c.length) * rate));
    for (let i = from; i < to; i++) {
      const t = i / rate - c.start;
      const up = fadeIn > 0 && t < fadeIn ? fadeCurve(c.fadeInShape, t / fadeIn) : 1;
      const down = fadeOut > 0 && t > c.length - fadeOut ? fadeCurve(c.fadeOutShape, (c.length - t) / fadeOut) : 1;
      out[i] += sound[i] * up * down;
    }
  }
  return out;
}
