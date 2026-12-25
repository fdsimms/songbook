import { copyClips, moveClips, pickedClips } from '../../core/clipGroup';
import { clipsToTrack } from '../../core/clipToTrack';
import { newId } from '../../core/id';
import { isMadeTrack, moveMade, playedOf } from '../../core/madeClips';
import { laidOver } from '../../core/overlap';
import { replaceClip } from '../../core/song';
import type { Clip, Song } from '../../core/types';
import type { Change } from '../../state/useSong';

/**
 * Moving, trimming and copying one clip on the Tracks tab, from a drag, its panel's buttons or a key alike. Each
 * lays the clip over whatever it now covers (`laidOver`): two clips never play at once on one track, whether one
 * was moved onto the other or its edge pulled over it.
 */

/** How far a made track's sound reaches, for a clip on one (`playedOf`); null for a recording. */
function playedFor(song: Song, clip: Clip): number | null {
  const track = song.tracks.find((t) => t.clips.some((c) => c.id === clip.id));
  return track && isMadeTrack(track) ? playedOf(song, track) : null;
}

/**
 * The clip moved by `by` seconds, with what the lines do over it when `lines` says so (`Settings.linesFollowClips`).
 * A Drums or Keys clip stays a window onto its sound, so what it plays follows where it goes (`moveMade`).
 */
export function moveOneClip(change: Change, clip: Clip, by: number, lines: boolean, now = true) {
  change((s) => movedAlong(s, clip, by, lines), { now });
}

function movedAlong(song: Song, clip: Clip, by: number, lines: boolean): Song {
  const played = playedFor(song, clip);
  if (played === null) return moveClips(song, [clip.id], by, lines, newId, new Date());
  return laidOver(replaceClip(song, moveMade(clip, by, played), new Date()), [clip.id], newId);
}

/** The clip with an edge moved (`trimStart`, `trimEnd`). Pulled out over the clip beside it, it plays in that clip's place there. */
export function trimClip(change: Change, next: Clip, now = true) {
  change((s) => laidOver(replaceClip(s, next, new Date()), [next.id], newId), { now });
}

/** A copy of the clip right after it, in the same track. Returns the copy's id so it can be opened. */
export function duplicateOneClip(change: Change, clip: Clip, lines: boolean): string {
  let id = clip.id;
  change(
    (s) => {
      const out = copyClips(s, [clip.id], lines, newId, new Date());
      id = out.ids[0] ?? clip.id;
      return out.song;
    },
    { now: true },
  );
  return id;
}

/**
 * Clips let go of after being carried (ClipLift.tsx), or sent with Move to track: along by `by` seconds and onto the
 * track `to`, null for a new one. Undefined when they stay on their own (`clipLanding`).
 */
export function dropClips(change: Change, ids: readonly string[], to: string | null | undefined, by: number, lines: boolean) {
  if (to !== undefined) return change((s) => clipsToTrack(s, ids, to, by, lines, newId, new Date()), { now: true });
  if (by === 0) return;
  change((s) => {
    const clips = pickedClips(s, ids);
    return clips.length === 1 ? movedAlong(s, clips[0], by, lines) : moveClips(s, ids, by, lines, newId, new Date());
  }, { now: true });
}
