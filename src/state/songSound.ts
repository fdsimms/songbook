import type { NativeClip, NativeMix } from '../../modules/song-audio';
import type { Levels } from '../core/duck';
import { comparedSound, type Comparing } from '../core/reference';
import { nativeSongReverb, type NativeSongReverb } from '../core/songReverb';
import type { Practice } from '../core/speed';
import { mixOf, type ScheduledClip } from '../core/timeline';
import type { Settings, Song } from '../core/types';
import { nativeWholeMix, type NativeWholeMix } from '../core/wholeMix';
import { engineMix, engineWholeMix } from './plugins';
import type { Storage } from './storage';

/** What the engine is handed of a song: its mix, its clips' files, and the name a load of it is known by. */

/** What playing a song depends on besides the song: none of it is saved with the song. */
export interface PlaybackSetup {
  song: Song;
  storage: Storage | null;
  settings: Settings;
  practice: Practice;
  mono: boolean;
  comparing: Comparing | null;
}

/** A song's mix, song reverb and whole mix, as the engine takes them. */
export interface SongSound {
  mix: NativeMix[];
  songReverb: NativeSongReverb;
  wholeMix: NativeWholeMix;
}

/**
 * The song as the engine plays it: its mix (plugin settings files made absolute), song reverb and whole
 * mix, with the mix or a reference silenced while comparing them (src/core/reference.ts).
 */
export function soundOf(
  s: Song,
  levels: Levels,
  storage: Storage | null,
  comparing: Comparing | null,
): SongSound {
  const { mix, songReverb, wholeMix } = comparedSound(s, { mix: mixOf(s, levels), songReverb: nativeSongReverb(s), wholeMix: nativeWholeMix(s, 'mix') }, comparing);
  return { mix: storage ? engineMix(s, mix, storage) : mix, songReverb, wholeMix: storage ? engineWholeMix(s, wholeMix, storage) : wholeMix };
}

/** The clips with their files' paths: in the song's folder unless a clip gives its own absolute `path` (a scrap's recording). */
export function nativeClips(s: Song | null, st: Storage, clips: readonly (ScheduledClip & { path?: string })[]): NativeClip[] {
  return clips.map((c) => ({ ...c, path: c.path ?? (s ? st.library.path(s.id, c.file) : c.file) }));
}

/**
 * What `engineHolds` knows a load by. The tracks too, not only the clips: the engine makes a track's
 * effects when it loads it, so a new track with no clips yet (armed to record onto, its reverb on)
 * needs a load of its own.
 */
export function loadKey(native: readonly NativeClip[], mix: readonly NativeMix[]): string {
  // Not a clip's volume: `setClipGains` changes that on what is loaded, so it needs no new load.
  // Nor the order of the tracks, which the engine doesn't hear.
  return JSON.stringify({ native: native.map(({ gain: _gain, ...clip }) => JSON.stringify(clip)).sort(), tracks: mix.map((m) => m.trackId).sort() });
}
