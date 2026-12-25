import { groupOf } from './groups';
import { holdsRecordings } from './madeClips';
import { replaceClipWith } from './song';
import { CUT_FADE, cutInto, STRENGTH_MOST, tightenedText, tightenInSong, type ClipTightening, type TrackTightened } from './tighten';
import { MIN_CLIP } from './timeline';
import type { Clip, Song, Track } from './types';

/**
 * Tightening several tracks at once: two microphones on one guitar, or parts played together. The notes are found in
 * one clip (src/core/tighten.ts), and every picked track is cut at the same moments and its pieces moved by the same
 * amount. Tightened each on its own, two recordings of one strum would be moved by slightly different amounts, which
 * is heard as a flam or a hollow sound.
 */

/** The tracks that can be tightened along with a clip: the other tracks of recordings with something under it, in the song's order. */
export function tracksUnder(song: Pick<Song, 'tracks'>, clip: Pick<Clip, 'id' | 'start' | 'length'>): Track[] {
  return song.tracks.filter((t) => holdsRecordings(t) && !t.clips.some((c) => c.id === clip.id) && t.clips.some((c) => overlaps(c, clip)));
}

/** The ones of them that start out picked: the tracks in the same group as the clip's. */
export function pickedToStart(song: Pick<Song, 'tracks'>, clip: Pick<Clip, 'id' | 'start' | 'length'>): string[] {
  const own = song.tracks.find((t) => t.clips.some((c) => c.id === clip.id));
  const group = own && groupOf(song.tracks, own);
  return group ? tracksUnder(song, clip).filter((t) => groupOf(song.tracks, t)?.id === group.id).map((t) => t.id) : [];
}

/** Whether enough of a clip is under another to be a piece of its own. */
function overlaps(a: Pick<Clip, 'start' | 'length'>, b: Pick<Clip, 'start' | 'length'>): boolean {
  return Math.min(a.start + a.length, b.start + b.length) - Math.max(a.start, b.start) >= MIN_CLIP;
}

/** A stretch of the song as it was before tightening, and how far it moved. */
interface Moved {
  from: number;
  to: number;
  shift: number;
}

/**
 * How the whole song would be cut to follow a tightened clip: its pieces, and what's before and after it, which stays
 * where it is. Where its start meets what's before, a move later is filled with the sound leading up to it and a move earlier cuts that
 * sound short, as between two notes (`tightenClip`); where it ends, what's after goes on from where its last piece stops.
 */
function movesOf({ original, pieces }: ClipTightening): Moved[] {
  const end = original.start + original.length;
  const inSong = pieces.map((p, i): Moved => {
    // A first piece moved to before the song's start was trimmed there; the others keep all of it, and are trimmed as they are placed.
    const from = i === 0 ? original.start : original.start + p.offset - original.offset;
    const shift = p.start - (original.start + p.offset - original.offset);
    return { from, to: end, shift };
  });
  for (let i = 0; i < inSong.length - 1; i++) {
    const [a, b] = [inSong[i], inSong[i + 1]];
    // Each piece ends where the next begins, once both have moved.
    a.to = b.from + b.shift - a.shift;
  }
  const first = inSong[0];
  const last = inSong[inSong.length - 1];
  const before: Moved = { from: -Infinity, to: original.start + Math.min(0, first.shift), shift: 0 };
  first.from -= Math.max(0, first.shift);
  return [before, ...inSong, { from: end + last.shift, to: Infinity, shift: 0 }];
}

/** A clip cut and moved as `moves` say; just the clip itself where nothing under it moved. */
function follow(clip: Clip, moves: readonly Moved[], newId: () => string): Clip[] {
  const from = clip.start;
  const to = clip.start + clip.length;
  const parts = moves.map((m) => ({ from: Math.max(from, m.from), to: Math.min(to, m.to), shift: m.shift, early: m.from < from })).filter((m) => m.to - m.from > 1e-6);
  if (parts.length === 0) return [clip];
  // What's too short to be a piece at either end goes with the one beside it, and so does a start there isn't enough of to fill the gap after it.
  while (parts.length > 1 && (parts[0].to - parts[0].from < MIN_CLIP || parts[1].early)) parts.shift();
  // Nor is there an end where the piece before it, running on under it, would play what's past the clip.
  while (parts.length > 1 && (to - parts[parts.length - 1].from < MIN_CLIP || to - parts[parts.length - 2].to < CUT_FADE)) parts.pop();
  parts[0].from = from;
  parts[parts.length - 1].to = to;
  const joined: typeof parts = [];
  for (const p of parts) {
    const last = joined[joined.length - 1];
    // Two that move alike don't need a cut between them.
    if (last && Math.abs(last.shift - p.shift) < 1e-9) last.to = p.to;
    else joined.push(p);
  }
  if (joined.every((p) => Math.abs(p.shift) < 0.0005)) return [clip];
  const intoTake = clip.offset - clip.start;
  return cutInto(clip, joined.map((p) => ({ from: p.from + intoTake, to: p.to + intoTake, shift: p.shift })), newId);
}

export interface TightenedTogether extends TrackTightened {
  /** How many tracks were cut, the clip's own included. */
  tracks: number;
}

/**
 * Tightens the clip `clipId` as `tightenInSong` does, then cuts and moves the clips under it on the tracks `trackIds`
 * the same way. `pieces` are the ones made on each track. Pressed again, every track is first put back as it was. Null when the clip is gone.
 */
export function tightenTogether(args: Omit<Parameters<typeof tightenInSong>[0], 'whole'> & { trackIds: readonly string[] }): { song: Song; result: TightenedTogether; made: ClipTightening[]; pieces: Clip[][] } | null {
  const { trackIds, ...rest } = args;
  const lead = tightenInSong({ ...rest, whole: false });
  if (!lead) return null;
  if (lead.result.moved === 0) return { ...lead, result: { ...lead.result, tracks: 0 }, pieces: [] };
  const own = lead.made[lead.made.length - 1];
  const moves = movesOf(own);
  let song = lead.song;
  const others: ClipTightening[] = [];
  const pieces = [lead.pieces];
  for (const track of tracksUnder(song, { ...own.original, id: args.clipId }).filter((t) => trackIds.includes(t.id))) {
    const made: Clip[] = [];
    for (const clip of track.clips.filter((c) => overlaps(c, own.original))) {
      const cut = follow(clip, moves, args.newId);
      if (cut.length === 1 && cut[0] === clip) continue;
      song = replaceClipWith(song, clip.id, cut, args.now);
      others.push({ original: clip, pieces: cut });
      made.push(...cut);
    }
    if (made.length > 0) pieces.push(made);
  }
  return { song, result: { ...lead.result, tracks: pieces.length }, made: [...lead.made.slice(0, -1), { ...own, others }], pieces };
}

/** What Tighten will do with several tracks, said before it's pressed. */
export function togetherHint(strength: number, grid: string, trackName: string, picked: number): string {
  if (picked === 0) return 'Pick another track to tighten with this one.';
  return `Finds each note on ${trackName}, cuts every picked track there, and moves the pieces together ${strength < STRENGTH_MOST ? 'part of the way' : 'all the way'} to the nearest ${grid}.`;
}

/** What the panel says after tightening several tracks. */
export function togetherText(result: TightenedTogether, grid: string): string {
  if (result.tracks < 2) return tightenedText(result, grid, false);
  const ms = Math.max(1, Math.round(result.furthest * 1000));
  const notes = result.moved === 1 ? '1 note' : `${result.moved} notes`;
  return `Moved ${notes}, the same way on ${result.tracks} tracks. The furthest moved ${ms} ms. Undo, at the top of the screen, puts the tracks back as they were.`;
}
