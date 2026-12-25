import { cutHole, PUNCH_FADE } from './punch';
import { fadesOf, MIN_CLIP, setFade } from './timeline';
import type { Clip, Song } from './types';

/**
 * Clips put where others already play on the same track: the newest placement wins. A clip moved,
 * duplicated or pasted over others plays in place of them, the way a take recorded over them does: the
 * clips underneath are trimmed back or split around it (`cutHole`, src/core/punch.ts), so two recordings
 * never play at once on one track, and at each edge where the track plays on the two crossfade over
 * `PUNCH_FADE`, inside the new clip. The new clip itself never moves: it only fades in or out over that
 * crossfade, so laying it over again changes nothing. An overlap shorter than half a crossfade is left alone
 * (a punch's own joins overlap by that much). Drums and note tracks are made from their beats and notes, so
 * their clips are left as they are.
 */

const HALF = PUNCH_FADE / 2;

/** The track's clips with `placed` laid over the rest of them (`laidOver`). */
export function layOver(clips: readonly Clip[], placed: readonly Clip[], newId: () => string): Clip[] {
  const ids = new Set(placed.map((c) => c.id));
  let rest: Clip[] = clips.filter((c) => !ids.has(c.id));
  const fitted: Clip[] = [];
  for (const p of placed) {
    const end = p.start + p.length;
    if (p.length <= PUNCH_FADE + MIN_CLIP) {
      fitted.push(p);
      continue;
    }
    // Something under the new clip's start or end plays on across it: the crossfade there.
    const across = (t: number) => rest.some((c) => c.start < t - 1e-6 && c.start + c.length > t + 1e-6);
    const fadeIn = across(p.start + HALF);
    const fadeOut = across(end - HALF);
    rest = cutHole(rest, { start: p.start + HALF, end: end - HALF }, newId);
    let out = p;
    if (fadeIn) out = setFade(out, 'in', Math.max(fadesOf(out).fadeIn, PUNCH_FADE));
    if (fadeOut) out = setFade(out, 'out', Math.max(fadesOf(out).fadeOut, PUNCH_FADE));
    fitted.push(out);
  }
  // The rest (and their pieces) first, then the placed clips, newest last.
  return [...rest, ...fitted];
}

/**
 * The song with the clips `ids` (just moved, duplicated or pasted) laid over the clips under them on their
 * tracks (`layOver`). Unchanged where nothing is under them.
 */
export function laidOver(song: Song, ids: readonly string[], newId: () => string): Song {
  const wanted = new Set(ids);
  let changed = false;
  const tracks = song.tracks.map((t) => {
    if (t.isGroup) return t;
    const placed = t.clips.filter((c) => wanted.has(c.id));
    if (placed.length === 0 || placed.length === t.clips.length) return t;
    const clips = layOver(t.clips, placed, newId);
    if (sameClips(clips, t.clips)) return t;
    changed = true;
    return { ...t, clips };
  });
  return changed ? { ...song, tracks } : song;
}

function sameClips(a: readonly Clip[], b: readonly Clip[]): boolean {
  if (a.length !== b.length) return false;
  const byId = new Map(b.map((c) => [c.id, c]));
  return a.every((c) => {
    const o = byId.get(c.id);
    return !!o && o.start === c.start && o.offset === c.offset && o.length === c.length && (o.fadeIn ?? 0) === (c.fadeIn ?? 0) && (o.fadeOut ?? 0) === (c.fadeOut ?? 0) && o.fadeInShape === c.fadeInShape && o.fadeOutShape === c.fadeOutShape;
  });
}
