import { DEFAULT_EFFECTS, parseEffects } from './effects';
import type { Song, TrackEffects } from './types';

/**
 * Effects on the whole mix: an EQ (the one a track has) and Glue, a slow, gentle compressor so the parts
 * move together. Every track and the song reverb go through them, the click doesn't, and Share mix sets
 * the loudness after them (src/core/mixdown.ts `masterPlan`). The engine's `WholeMixBus` only sets these
 * numbers on Apple's EQ and dynamics processor, the same two a track uses.
 */
export interface WholeMix {
  eq: TrackEffects['eq'];
  /** `amount` 0 (gentle) to 1 (strong). */
  glue: { on: boolean; amount: number };
}

/** Both off, each set to where it starts when turned on. */
export const DEFAULT_WHOLE_MIX: WholeMix = {
  eq: DEFAULT_EFFECTS.eq,
  glue: { on: false, amount: 0.5 },
};

/** The song's whole-mix effects, or both off. */
export function wholeMixOf(song: Pick<Song, 'wholeMix'>): WholeMix {
  return song.wholeMix ?? DEFAULT_WHOLE_MIX;
}

/** The whole mix as read from a song file: anything missing or out of range is the default. Absent stays absent. */
export function parseWholeMix(raw: unknown): WholeMix | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const glue = r.glue && typeof r.glue === 'object' ? (r.glue as Record<string, unknown>) : {};
  const amount = typeof glue.amount === 'number' && Number.isFinite(glue.amount) ? Math.min(1, Math.max(0, glue.amount)) : DEFAULT_WHOLE_MIX.glue.amount;
  return {
    eq: parseEffects({ eq: r.eq }).eq,
    glue: { on: glue.on === true, amount },
  };
}

/** Whether either is on, so the whole mix changes how the song sounds at all. */
export function wholeMixUsed(song: Pick<Song, 'wholeMix'>): boolean {
  const m = wholeMixOf(song);
  return m.eq.on || m.glue.on;
}

/** What the Whole mix row on Layers says: what's on, or that nothing is. */
export function wholeMixSummary(song: Pick<Song, 'wholeMix'>): string {
  const m = wholeMixOf(song);
  if (m.eq.on && m.glue.on) return 'EQ and Glue on';
  if (m.eq.on) return 'EQ on';
  if (m.glue.on) return 'Glue on';
  return 'Nothing on the whole mix';
}

/** The numbers modules/song-audio's whole mix takes: EQ as a track's (dB, Hz), Glue as Apple's dynamics processor (dB, seconds). */
export interface NativeWholeMix {
  eqOn: boolean;
  eqBass: number;
  eqMiddle: number;
  eqMiddleAt: number;
  eqTreble: number;
  eqLowCut: boolean;
  glueOn: boolean;
  glueThreshold: number;
  glueHeadroom: number;
  glueGain: number;
  glueAttack: number;
  glueRelease: number;
}

/** Glue's attack and release, in seconds: slow enough to let a drum's hit through, back in time for the next. */
const GLUE_ATTACK = 0.03;
const GLUE_RELEASE = 0.15;

/**
 * Where the whole mix goes: all of it on a mix of the song (playback, Share mix, a section's alarm
 * clip), the EQ alone on stems as in the mix, and nothing on a merge, which becomes a track and so goes
 * through the whole mix again when it plays. The EQ is the same on stems summed as on the mix; Glue
 * isn't, since it would answer to each stem's own loudest moments, so stems leave it out.
 */
export type WholeMixUse = 'mix' | 'stems' | 'none';

export function nativeWholeMix(song: Pick<Song, 'wholeMix'>, use: WholeMixUse): NativeWholeMix {
  const m = wholeMixOf(song);
  // A gentle amount nudges only the loudest moments; a strong one squeezes more, and a little of what
  // it takes off is given back so turning Glue on doesn't make the song noticeably quieter.
  const threshold = Math.round((-8 - 10 * m.glue.amount) * 10) / 10;
  return {
    eqOn: use !== 'none' && m.eq.on,
    eqBass: m.eq.bass,
    eqMiddle: m.eq.middle,
    eqMiddleAt: m.eq.middleAt,
    eqTreble: m.eq.treble,
    eqLowCut: m.eq.lowCut,
    glueOn: use === 'mix' && m.glue.on,
    glueThreshold: threshold,
    glueHeadroom: Math.round((10 - 6 * m.glue.amount) * 10) / 10,
    glueGain: Math.round(-threshold * 0.2 * 10) / 10,
    glueAttack: GLUE_ATTACK,
    glueRelease: GLUE_RELEASE,
  };
}

/** The whole mix doing nothing: for a mix with no song around it (one take, the click, a dry stem). */
export const NO_WHOLE_MIX: NativeWholeMix = nativeWholeMix({}, 'none');
