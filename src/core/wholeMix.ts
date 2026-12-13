import { DEFAULT_EQ, nativeEq, parseEq, type NativeEq } from './eq';
import type { Song, TrackEffects } from './types';
import { nativeWidth, parseWidth, WIDTH_START } from './width';
import { nativeSaturation, parseSaturation, SATURATION_START, type NativeSaturation } from './saturation';

/**
 * Effects on the whole mix: an EQ (the one a track has), Saturation (src/core/saturation.ts), Glue, a
 * slow, gentle compressor so the parts move together, and stereo width (src/core/width.ts). Every track and the song reverb go through them,
 * the click doesn't, and Share mix sets the loudness after them (src/core/mixdown.ts `masterPlan`). The
 * engine's `WholeMixBus` only sets these numbers on Apple's EQ and dynamics processor, the same two a
 * track uses, and on its own saturation and width units, in that order.
 */
export interface WholeMix {
  eq: TrackEffects['eq'];
  saturation: TrackEffects['saturation'];
  /** `amount` 0 (gentle) to 1 (strong). */
  glue: { on: boolean; amount: number };
  /** `amount` 0 (mono) to 2, with 1 as it was. */
  width: TrackEffects['width'];
}

/** All off, each set to where it starts when turned on. */
export const DEFAULT_WHOLE_MIX: WholeMix = {
  eq: DEFAULT_EQ,
  saturation: { on: false, amount: SATURATION_START },
  glue: { on: false, amount: 0.5 },
  width: { on: false, amount: WIDTH_START },
};

/** The song's whole-mix effects, or all off. */
export function wholeMixOf(song: Pick<Song, 'wholeMix'>): WholeMix {
  return song.wholeMix ?? DEFAULT_WHOLE_MIX;
}

/** The whole mix as read from a song file: anything missing or out of range is the default. Absent stays absent. */
export function parseWholeMix(raw: unknown): WholeMix | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const glue = r.glue && typeof r.glue === 'object' ? (r.glue as Record<string, unknown>) : {};
  const amount = typeof glue.amount === 'number' && Number.isFinite(glue.amount) ? Math.min(1, Math.max(0, glue.amount)) : DEFAULT_WHOLE_MIX.glue.amount;
  const width = r.width && typeof r.width === 'object' ? (r.width as Record<string, unknown>) : {};
  return {
    eq: parseEq(r.eq),
    saturation: parseSaturation(r.saturation, DEFAULT_WHOLE_MIX.saturation),
    glue: { on: glue.on === true, amount },
    width: { on: width.on === true, amount: parseWidth(width.amount, DEFAULT_WHOLE_MIX.width.amount) },
  };
}

/** Whether any is on, so the whole mix changes how the song sounds at all. */
export function wholeMixUsed(song: Pick<Song, 'wholeMix'>): boolean {
  const m = wholeMixOf(song);
  return m.eq.on || m.saturation.on || m.glue.on || m.width.on;
}

/** What the Whole mix row on Layers says: what's on ("EQ, Glue and Stereo width on"), or that nothing is. */
export function wholeMixSummary(song: Pick<Song, 'wholeMix'>): string {
  const m = wholeMixOf(song);
  const on = [m.eq.on && 'EQ', m.saturation.on && 'Saturation', m.glue.on && 'Glue', m.width.on && 'Stereo width'].filter((n): n is string => !!n);
  if (on.length === 0) return 'Nothing on the whole mix';
  const names = on.length === 1 ? on[0] : `${on.slice(0, -1).join(', ')} and ${on[on.length - 1]}`;
  return `${names} on`;
}

/** The numbers modules/song-audio's whole mix takes: EQ as a track's (`nativeEq`), Glue as Apple's dynamics processor (dB, seconds). */
export interface NativeWholeMix extends NativeEq, NativeSaturation {
  glueOn: boolean;
  glueThreshold: number;
  glueHeadroom: number;
  glueGain: number;
  glueAttack: number;
  glueRelease: number;
  widthOn: boolean;
  widthSides: number;
}

/** Glue's attack and release, in seconds: slow enough to let a drum's hit through, back in time for the next. */
const GLUE_ATTACK = 0.03;
const GLUE_RELEASE = 0.15;

/**
 * Where the whole mix goes: all of it on a mix of the song (playback, Share mix, a section's alarm
 * clip), the EQ alone on stems as in the mix, and nothing on a merge, which becomes a track and so goes
 * through the whole mix again when it plays. The EQ is the same on stems summed as on the mix; Glue and
 * Saturation aren't, since they would answer to each stem's own loudest moments, so stems leave them out. Width is left
 * out of stems with it, so a stem is each part as it was placed, to be mixed again elsewhere.
 */
export type WholeMixUse = 'mix' | 'stems' | 'none';

export function nativeWholeMix(song: Pick<Song, 'wholeMix'>, use: WholeMixUse): NativeWholeMix {
  const m = wholeMixOf(song);
  // A gentle amount nudges only the loudest moments; a strong one squeezes more, and a little of what
  // it takes off is given back so turning Glue on doesn't make the song noticeably quieter.
  const threshold = Math.round((-8 - 10 * m.glue.amount) * 10) / 10;
  return {
    ...nativeEq(m.eq, use !== 'none' && m.eq.on),
    ...nativeSaturation({ on: use === 'mix' && m.saturation.on, amount: m.saturation.amount }),
    glueOn: use === 'mix' && m.glue.on,
    glueThreshold: threshold,
    glueHeadroom: Math.round((10 - 6 * m.glue.amount) * 10) / 10,
    glueGain: Math.round(-threshold * 0.2 * 10) / 10,
    glueAttack: GLUE_ATTACK,
    glueRelease: GLUE_RELEASE,
    ...nativeWidth({ on: use === 'mix' && m.width.on, amount: m.width.amount }),
  };
}

/** The whole mix doing nothing: for a mix with no song around it (one take, the click, a dry stem). */
export const NO_WHOLE_MIX: NativeWholeMix = nativeWholeMix({}, 'none');
