import { copiedLines, linesPasted, type CopiedLines } from './clipLines';
import { holdsRecordings } from './madeClips';
import { laidOver } from './overlap';
import { recordingIds } from './stretchedTakes';
import type { Clip, Song, Take, Track } from './types';

/**
 * Clips copied on the Tracks tab (Copy, Command-C) to paste somewhere else (Paste, Command-V), in the same
 * song or another one. It holds the clips as they were, the track each came from and the recordings they
 * play; pasting makes new clips from them, so it can be pasted again and again. Pasting into another song
 * brings the recordings along: their files are copied into that song first (`takesToBring`, then
 * `Library.copyTakes`), keeping their ids, so pasting the same clips there again doesn't copy them twice.
 */
export interface ClipBoard {
  songId: string;
  /** Each copied clip and the track it came from, in the order the song keeps them, with that track's lines as they were. */
  clips: { trackId: string; trackName: string; clip: Clip; lines: CopiedLines }[];
  /** The recordings the clips play, as their song had them; for a stretched clip (src/core/stretch.ts), its sound and the recording that's from. */
  takes: Take[];
}

/** The picked clips put on the clipboard, or null when none of them is still in the song. */
export function boardOf(song: Song, ids: readonly string[]): ClipBoard | null {
  const wanted = new Set(ids);
  const clips = song.tracks.flatMap((t) => t.clips.filter((c) => wanted.has(c.id)).map((clip) => ({ trackId: t.id, trackName: t.name, clip, lines: copiedLines(song, t) })));
  if (clips.length === 0) return null;
  const recording = recordingIds(song.takes);
  const used = new Set(clips.flatMap((c) => [c.clip.takeId, recording(c.clip.takeId)]));
  return { songId: song.id, clips, takes: song.takes.filter((t) => used.has(t.id)) };
}

/** Whether pasted clips can go onto a track: one of recordings, not a Drums or note track, a group or a reference. */
export function takesPaste(track: Track): boolean {
  return holdsRecordings(track);
}

/** A track a clip is pasted onto: one the song has, or (`isNew`) one made for it in another song. */
export interface PasteTarget {
  id: string;
  name: string;
  isNew: boolean;
}

/** `name`, or the first of "name 2", "name 3"... that isn't taken. */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/**
 * Where each copied clip would be pasted, by its id, leaving out a clip that can't be pasted. Clips copied
 * from one track go onto `onto` when it's given and can take them; otherwise each goes onto its own track,
 * so clips copied from several tracks keep their tracks. In another song a clip's own track is one of the
 * same id, made for it (named as it was) when the song hasn't got it yet. Left out: in the same song, a clip
 * whose recording or own track has since gone; in another song, a reference recording (someone else's,
 * which belongs to the song it was added to).
 */
export function pasteTargets(song: Song, board: ClipBoard, onto: string | null): Map<string, PasteTarget> {
  const out = new Map<string, PasteTarget>();
  const same = board.songId === song.id;
  // Cutting a stretched clip lets its sound go from the song, so that comes back from the clipboard.
  const takes = new Map((same ? [...song.takes, ...board.takes.filter((t) => t.stretched)] : board.takes).map((t) => [t.id, t]));
  const tracks = new Map(song.tracks.map((t) => [t.id, t]));
  const fromOne = new Set(board.clips.map((c) => c.trackId)).size === 1;
  const target = onto ? tracks.get(onto) : undefined;
  const taken = new Set(song.tracks.map((t) => t.name));
  const made = new Map<string, PasteTarget>();
  for (const { trackId, trackName, clip } of board.clips) {
    const take = takes.get(clip.takeId);
    if (!take || (!same && take.reference)) continue;
    if (fromOne && target && takesPaste(target)) {
      out.set(clip.id, { id: target.id, name: target.name, isNew: false });
      continue;
    }
    const own = tracks.get(trackId);
    if (own) {
      if (!own.drums && !own.notes && !own.isGroup && (same || takesPaste(own))) out.set(clip.id, { id: own.id, name: own.name, isNew: false });
      continue;
    }
    if (same) continue;
    let fresh = made.get(trackId);
    if (!fresh) {
      fresh = { id: trackId, name: freeName(trackName, taken), isNew: true };
      taken.add(fresh.name);
      made.set(trackId, fresh);
    }
    out.set(clip.id, fresh);
  }
  return out;
}

/** The one track everything on the clipboard would go onto, or null when it's several (or none). For saying where Paste puts them. */
export function pasteTrack(song: Song, board: ClipBoard, onto: string | null): PasteTarget | null {
  const targets = [...new Map([...pasteTargets(song, board, onto).values()].map((t) => [t.id, t])).values()];
  return targets.length === 1 ? targets[0] : null;
}

/** How many clips Paste would make. */
export function pasteCount(song: Song, board: ClipBoard, onto: string | null): number {
  return pasteTargets(song, board, onto).size;
}

/**
 * The recordings Paste brings into the song: those the pasted clips play that it hasn't got. Their files are copied
 * in before the song names them. Within the same song, only the sound of a stretched clip that was cut.
 */
export function takesToBring(song: Song, board: ClipBoard, onto: string | null): Take[] {
  const has = new Set(song.takes.map((t) => t.id));
  const pasted = pasteTargets(song, board, onto);
  const recording = recordingIds(board.takes);
  const used = new Set(board.clips.filter(({ clip }) => pasted.has(clip.id)).flatMap(({ clip }) => [clip.takeId, recording(clip.takeId)]));
  return board.takes.filter((t) => used.has(t.id) && !has.has(t.id) && (board.songId !== song.id || !!t.stretched));
}

/**
 * The clipboard's clips pasted as new clips, the earliest starting at `at` (the playhead, never before 0)
 * and the rest with the same gaps after it, each on the track `pasteTargets` gives, with the recordings and
 * tracks they need added to the song, laid over whatever already plays there (`laidOver`). With `lines`, what the
 * lines did over each comes along (`linesPasted`). Returns the new clips' ids, which become the picked clips so
 * they can be dragged into place.
 */
export function pasteBoard(song: Song, board: ClipBoard, at: number, onto: string | null, lines: boolean, makeId: () => string, now: Date): { song: Song; ids: string[] } {
  const where = pasteTargets(song, board, onto);
  const pasting = board.clips.filter(({ clip }) => where.has(clip.id));
  if (pasting.length === 0) return { song, ids: [] };
  const earliest = Math.min(...pasting.map(({ clip }) => clip.start));
  const by = Math.max(0, at) - earliest;
  const made = pasting.map((p) => ({ from: p, trackId: where.get(p.clip.id)!.id, clip: { ...p.clip, id: makeId(), start: p.clip.start + by } }));
  const newTracks = [...new Map([...where.values()].filter((t) => t.isNew).map((t) => [t.id, t])).values()].map(
    (t): Track => ({ id: t.id, name: t.name, volume: 1, pan: 0, muted: false, solo: false, clips: [] }),
  );
  const ids = made.map((m) => m.clip.id);
  const pasted: Song = {
    ...song,
    updatedAt: now.toISOString(),
    takes: [...song.takes, ...takesToBring(song, board, onto)],
    tracks: [...song.tracks, ...newTracks].map((t) => {
      const add = made.filter((m) => m.trackId === t.id).map((m) => m.clip);
      return add.length > 0 ? { ...t, clips: [...t.clips, ...add] } : t;
    }),
  };
  const lined = lines ? made.reduce((s, m) => linesPasted(s, m.trackId, m.trackId === m.from.trackId, m.from.clip, m.from.lines, m.clip.start), pasted) : pasted;
  return { song: laidOver(lined, ids, makeId), ids };
}
