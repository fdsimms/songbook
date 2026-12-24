import { landRecording } from './comp';
import { trackForInput } from './recordingInput';
import { addTrack, newTrack, nextTrackName } from './song';
import type { Clip, Song } from './types';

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

/** The song with each recording landed on its track. */
export function landed(song: Song, landings: readonly Landing[], newId: () => string, now: Date): Song {
  let out = song;
  for (const { trackId, input, playing, whole } of landings) {
    let on = input !== null ? trackForInput(out.tracks, input) : out.tracks.some((t) => t.id === trackId) ? trackId : null;
    if (on === null) {
      const track = newTrack(input ?? nextTrackName(out), now);
      out = addTrack(out, track, now);
      on = track.id;
    }
    out = landRecording(out, on, { id: newId(), ...playing }, whole, newId, now);
  }
  return out;
}
