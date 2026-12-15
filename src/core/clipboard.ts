import type { Clip, Song, Track } from './types';

/**
 * Clips copied on the Tracks tab (Copy, Command-C) to paste somewhere else in the same song (Paste,
 * Command-V). It holds the clips as they were and the track each came from; pasting makes new clips from
 * them, so it can be pasted again and again. Only within its own song: a clip in another song would need
 * its recording copied over too.
 */
export interface ClipBoard {
  songId: string;
  /** Each copied clip and the track it came from, in the order the song keeps them. */
  clips: { trackId: string; clip: Clip }[];
}

/** The picked clips put on the clipboard, or null when none of them is still in the song. */
export function boardOf(song: Song, ids: readonly string[]): ClipBoard | null {
  const wanted = new Set(ids);
  const clips = song.tracks.flatMap((t) => t.clips.filter((c) => wanted.has(c.id)).map((clip) => ({ trackId: t.id, clip })));
  return clips.length > 0 ? { songId: song.id, clips } : null;
}

/** Whether pasted clips can go onto a track: one of recordings, not a Drums or note track, a group or a reference. */
export function takesPaste(track: Track): boolean {
  return !track.drums && !track.notes && !track.isGroup && !track.reference;
}

/**
 * Where each copied clip would be pasted, as clip id to track id, leaving out a clip that can't be pasted
 * (its recording or its own track is gone). Clips copied from one track go onto `onto` when it's given and
 * can take them, or back onto their own track; clips from several tracks keep their tracks, so a part
 * copied across tracks stays together. Empty when the clipboard is from another song.
 */
export function pasteTracks(song: Song, board: ClipBoard, onto: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (board.songId !== song.id) return out;
  const takes = new Set(song.takes.map((t) => t.id));
  const tracks = new Map(song.tracks.map((t) => [t.id, t]));
  const fromOne = new Set(board.clips.map((c) => c.trackId)).size === 1;
  const target = onto ? tracks.get(onto) : undefined;
  for (const { trackId, clip } of board.clips) {
    if (!takes.has(clip.takeId)) continue;
    const own = tracks.get(trackId);
    const to = fromOne && target && takesPaste(target) ? target : own && !own.drums && !own.notes && !own.isGroup ? own : null;
    if (to) out.set(clip.id, to.id);
  }
  return out;
}

/** The one track everything on the clipboard would go onto, or null when it's several (or none). For saying where Paste puts them. */
export function pasteTrack(song: Song, board: ClipBoard, onto: string | null): Track | null {
  const ids = new Set(pasteTracks(song, board, onto).values());
  return ids.size === 1 ? song.tracks.find((t) => ids.has(t.id)) ?? null : null;
}

/** How many clips Paste would make. */
export function pasteCount(song: Song, board: ClipBoard, onto: string | null): number {
  return pasteTracks(song, board, onto).size;
}

/**
 * The clipboard's clips pasted as new clips, the earliest starting at `at` (the playhead, never before 0)
 * and the rest with the same gaps after it, each on the track `pasteTracks` gives. Returns the new clips'
 * ids, which become the picked clips so they can be dragged into place.
 */
export function pasteBoard(song: Song, board: ClipBoard, at: number, onto: string | null, makeId: () => string, now: Date): { song: Song; ids: string[] } {
  const where = pasteTracks(song, board, onto);
  const pasting = board.clips.filter(({ clip }) => where.has(clip.id));
  if (pasting.length === 0) return { song, ids: [] };
  const earliest = Math.min(...pasting.map(({ clip }) => clip.start));
  const by = Math.max(0, at) - earliest;
  const made = pasting.map(({ clip }) => ({ trackId: where.get(clip.id)!, clip: { ...clip, id: makeId(), start: clip.start + by } }));
  return {
    song: {
      ...song,
      updatedAt: now.toISOString(),
      tracks: song.tracks.map((t) => {
        const add = made.filter((m) => m.trackId === t.id).map((m) => m.clip);
        return add.length > 0 ? { ...t, clips: [...t.clips, ...add] } : t;
      }),
    },
    ids: made.map((m) => m.clip.id),
  };
}
