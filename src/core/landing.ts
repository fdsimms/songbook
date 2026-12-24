import { landRecording } from './comp';
import { trackForInput } from './recordingInput';
import { addTrack, newTrack, nextTrackName } from './song';
import type { Clip, Song, Track } from './types';

/**
 * Putting finished recordings on the timeline, once their takes are in the song (src/state/useTransport.ts).
 *
 * The two are apart because Undo takes back only the second: it takes the recording off the track, puts back
 * what it covered, and takes away a track made for it. The take stays in Takes, since its file is on disk.
 */

/** One take on its way to a track. */
export interface Landing {
  /** The track recorded on; one that's gone, or null, is a new track. */
  trackId: string | null;
  /** The track named for an interface's own input ("Input 2"), which it goes on instead of `trackId`, made if the song has none. */
  input: string | null;
  /** What plays: the whole recording, the pass picked of a loop, or the stretch punched in. */
  playing: Omit<Clip, 'id'>;
  /** The whole of it, kept to comp from (`recordOver`, src/core/comp.ts). */
  whole: Omit<Clip, 'id'>;
}

/** The track each recording goes on, or null for a new one. */
function trackOf(song: Song, { trackId, input }: Landing): string | null {
  return input !== null ? trackForInput(song.tracks, input) : song.tracks.some((t) => t.id === trackId) ? trackId : null;
}

/** How many new tracks `landings` make at most. */
export function newTracksFor(song: Song, landings: readonly Landing[]): number {
  return landings.filter((l) => trackOf(song, l) === null).length;
}

/**
 * The song with each recording landed on its track. `starts` are the new tracks made for the recording, each with
 * the sound picked for it (src/core/newTrackSound.ts), used in turn; past them a new track starts with no effects.
 */
export function landed(song: Song, landings: readonly Landing[], starts: readonly Track[], newId: () => string, now: Date): Song {
  let out = song;
  const ready = [...starts];
  for (const landing of landings) {
    const { input, playing, whole } = landing;
    let on = trackOf(out, landing);
    if (on === null) {
      const name = input ?? nextTrackName(out);
      const start = ready.shift();
      const track = start ? { ...start, name } : newTrack(name, now);
      out = addTrack(out, track, now);
      on = track.id;
    }
    out = landRecording(out, on, { id: newId(), ...playing }, whole, newId, now);
  }
  return out;
}
