import { fadeCurve } from './fadeShape';
import { fadeFields, fadesOf } from './timeline';
import { SILENT_LINE_DB } from './volume';
import type { ScheduledClip } from './timeline';
import type { Clip, FadeShape, Track, VolumePoint } from './types';

/**
 * Where a clip's fades are played. Most ramp the clip itself, before the track's effects
 * (src/core/loop.ts `withFades`). A compressor turns a part back up as it gets quieter, which undoes
 * a fade made before it, so on a track with Compression on, the fade in the track starts with and the
 * fade out it ends with are played after the effects instead, as points on the track's volume line.
 */

/** A shorter fade is there to stop a click and stays on the clip: after the effects it would cut off the reverb or echo ringing on. */
export const LATE_FADE_LEAST = 0.5;

type Fades = Pick<ScheduledClip, 'fadeIn' | 'fadeOut' | 'fadeInShape' | 'fadeOutShape' | 'lateFadeIn' | 'lateFadeOut'>;

/** The clip's fades, each either on the clip or after the track's effects. */
export function placedFades(track: Track, clip: Clip): Fades {
  const { fadeIn, fadeOut } = fadesOf(clip);
  const fitted = { ...clip, fadeIn, fadeOut };
  const out: Fades = { fadeIn, fadeOut, ...fadeFields(fitted, 'in'), ...fadeFields(fitted, 'out') };
  // Not a note track: its keys play live through the same volume, and would be silent past a fade out.
  if (!track.effects?.compression.on || track.notes) return out;
  // Only with the fade to itself: the volume line would fade any other clip playing there too.
  const others = track.clips.filter((c) => c.id !== clip.id && c.length > 0);
  if (fadeIn >= LATE_FADE_LEAST && others.every((c) => c.start >= clip.start + fadeIn - 1e-6)) {
    out.fadeIn = 0;
    out.lateFadeIn = fadeIn;
  }
  if (fadeOut >= LATE_FADE_LEAST && others.every((c) => c.start + c.length <= clip.start + clip.length - fadeOut + 1e-6)) {
    out.fadeOut = 0;
    out.lateFadeOut = fadeOut;
  }
  return out;
}

/** Points a fade is drawn with on the volume line, which is straight in dB between them. */
const STEPS = 16;
/** The same curve a clip's fade has (`fadeCurve`), in dB, `f` of the way up from silent. */
const fadeDb = (shape: FadeShape | undefined, f: number) => (f <= 0 ? SILENT_LINE_DB : Math.round(200 * Math.log10(fadeCurve(shape, f))) / 10 + 0);

/** The volume points, in song time, of the fades `trackId` plays after its effects. Empty for none. */
export function lateFadePoints(schedule: readonly ScheduledClip[], trackId: string): VolumePoint[] {
  const out: VolumePoint[] = [];
  for (const c of schedule) {
    if (c.trackId !== trackId) continue;
    if (c.lateFadeIn) for (let k = 0; k <= STEPS; k++) out.push({ at: c.start + (k * c.lateFadeIn) / STEPS, db: fadeDb(c.fadeInShape, k / STEPS) });
    if (c.lateFadeOut) for (let k = STEPS; k >= 0; k--) out.push({ at: c.start + c.length - (k * c.lateFadeOut) / STEPS, db: fadeDb(c.fadeOutShape, k / STEPS) });
  }
  return out.sort((a, b) => a.at - b.at);
}
