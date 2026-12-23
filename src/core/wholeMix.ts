import { DEFAULT_EQ, nativeEq, parseEq, type NativeEq } from './eq';
import { hasPluginsOn, nativePlugins, parsePlugins, pluginsOf, type NativePlugin } from './plugins';
import { nativeBeat, type NativeBeat } from './songBeat';
import type { Song, TrackEffects, TrackPlugin } from './types';
import { nativeWidth, parseWidth, WIDTH_START } from './width';
import { nativeSaturation, parseSaturation, SATURATION_START, type NativeSaturation } from './saturation';

/**
 * Effects on the whole mix: an EQ (the one a track has), Saturation (src/core/saturation.ts), Glue, a
 * slow, gentle compressor so the parts move together, and stereo width (src/core/width.ts). Every track and the song reverb go through them,
 * the click doesn't, and Share mix sets the loudness after them (src/core/mixdown.ts `masterPlan`). The
 * engine's `WholeMixBus` only sets these numbers on Apple's EQ and dynamics processor, the same two a
 * track uses, and on its own saturation and width units, in that order. Effect plugins (src/core/plugins.ts)
 * play after them, in the order added, and so does Share mix's loudness. Stems leave the plugins out, as Glue and
 * Saturation: a plugin would answer to each stem's own sound.
 */
export interface WholeMix {
  eq: TrackEffects['eq'];
  saturation: TrackEffects['saturation'];
  /** `amount` 0 (gentle) to 1 (strong). */
  glue: { on: boolean; amount: number };
  /** `amount` 0 (mono) to 2, with 1 as it was. */
  width: TrackEffects['width'];
  /** Effect plugins from other apps, in the order they play. Absent is none. */
  plugins?: TrackPlugin[];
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
  const plugins = parsePlugins(r.plugins);
  return {
    eq: parseEq(r.eq),
    saturation: parseSaturation(r.saturation, DEFAULT_WHOLE_MIX.saturation),
    glue: { on: glue.on === true, amount },
    width: { on: width.on === true, amount: parseWidth(width.amount, DEFAULT_WHOLE_MIX.width.amount) },
    ...(plugins ? { plugins } : {}),
  };
}

/** Whether any is on, so the whole mix changes how the song sounds at all. */
export function wholeMixUsed(song: Pick<Song, 'wholeMix'>): boolean {
  const m = wholeMixOf(song);
  return m.eq.on || m.saturation.on || m.glue.on || m.width.on || hasPluginsOn(m);
}

/** What's on the whole mix, by the names its panel gives them, in the order they play. */
export function wholeMixOn(song: Pick<Song, 'wholeMix'>): string[] {
  const m = wholeMixOf(song);
  const plugins = pluginsOf(m).filter((p) => p.on).map((p) => p.name);
  return [m.eq.on && 'EQ', m.saturation.on && 'Saturation', m.glue.on && 'Glue', m.width.on && 'Stereo width', ...plugins].filter((n): n is string => !!n);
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
  /** Its plugins as the engine loads them: settings files relative to the song's folder here, made absolute by the state layer (`engineWholeMix`). */
  plugins: NativePlugin[];
  /** The song's tempo and beat, which every plugin in the mix is told, the tracks' included (src/core/songBeat.ts). Here because everything that plays or mixes a song is handed its whole mix. */
  beat: NativeBeat | null;
}

/** Glue's attack and release, in seconds: slow enough to let a drum's hit through, back in time for the next. */
const GLUE_ATTACK = 0.03;
const GLUE_RELEASE = 0.15;

/**
 * Where the whole mix goes: all of it on a mix of the song (playback, Share mix, a section's alarm
 * clip), the EQ and Width on stems as in the mix, and nothing on a merge, which becomes a track and so goes
 * through the whole mix again when it plays. The EQ and Width are the same on stems summed as on the mix
 * (each only scales and filters, the same on every stem, so the sum is the same); Glue and Saturation
 * aren't, since they would answer to each stem's own loudest moments, so stems leave them out.
 */
export type WholeMixUse = 'mix' | 'stems' | 'none';

export function nativeWholeMix(song: Pick<Song, 'wholeMix'> & Parameters<typeof nativeBeat>[0], use: WholeMixUse): NativeWholeMix {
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
    ...nativeWidth({ on: use !== 'none' && m.width.on, amount: m.width.amount }),
    plugins: use === 'mix' ? nativePlugins(m) : [],
    beat: nativeBeat(song),
  };
}

/** The whole mix doing nothing: for a mix with no song around it (one take, the click, a dry stem). */
export const NO_WHOLE_MIX: NativeWholeMix = nativeWholeMix({}, 'none');
