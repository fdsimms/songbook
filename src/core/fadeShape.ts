import { fadesOf, setFade } from './timeline';
import type { Clip, FadeShape } from './types';

/**
 * How a clip's fade goes between silent and full. Each fade has its own, and a fade out is its shape played the
 * other way round. What plays (`withFades`, src/core/loop.ts, and `lateFadePoints`, src/core/fades.ts), the
 * waveform and the curve drawn over the clip all ask `fadeCurve`, so they can't differ.
 */

/** The shapes in the order the clip's panel shows them. Round is the one a fade has until another is picked. */
export const FADE_SHAPES: readonly { shape: FadeShape; name: string }[] = [
  { shape: 'round', name: 'Round' },
  { shape: 'straight', name: 'Straight' },
  { shape: 'steep', name: 'Steep' },
  { shape: 's', name: 'S-curve' },
];

/** How long a fade is when a shape is picked for an edge that hasn't one, in seconds. */
export const FIRST_FADE = 0.6;

/** The level `f` of the way up from silent (0) to full (1). Round is equal power, so two of them crossfade evenly. */
export function fadeCurve(shape: FadeShape | undefined, f: number): number {
  const x = Math.min(1, Math.max(0, f));
  if (shape === 'straight') return x;
  if (shape === 'steep') return x * x * x;
  if (shape === 's') return x * x * (3 - 2 * x);
  return Math.sin((x * Math.PI) / 2);
}

/** The shape of the clip's fade at `edge`, or null while there's no fade there. */
export function fadeShapeOf(clip: Clip, edge: 'in' | 'out'): FadeShape | null {
  const fades = fadesOf(clip);
  if ((edge === 'in' ? fades.fadeIn : fades.fadeOut) <= 0) return null;
  return (edge === 'in' ? clip.fadeInShape : clip.fadeOutShape) ?? 'round';
}

/** What a shape is called, for the clip's panel and the MCP. */
export function fadeShapeName(shape: FadeShape | null): string {
  return FADE_SHAPES.find((s) => s.shape === shape)?.name ?? FADE_SHAPES[0].name;
}

/** The clip with that shape for its fade at `edge`, which starts at `FIRST_FADE` when there was none (or as much as there's room for). */
export function setFadeShape(clip: Clip, edge: 'in' | 'out', shape: FadeShape): Clip {
  const faded = fadeShapeOf(clip, edge) === null ? setFade(clip, edge, FIRST_FADE) : clip;
  if (fadeShapeOf(faded, edge) === null) return clip;
  const { [edge === 'in' ? 'fadeInShape' : 'fadeOutShape']: _was, ...rest } = faded;
  // Round is what no shape means, so a song that never picked one reads back as it was.
  if (shape === 'round') return rest;
  return edge === 'in' ? { ...rest, fadeInShape: shape } : { ...rest, fadeOutShape: shape };
}

/** A shape from a song's file, or undefined for Round and for anything this version doesn't know. */
export function storedFadeShape(v: unknown): FadeShape | undefined {
  return FADE_SHAPES.find((s) => s.shape === v && s.shape !== 'round')?.shape;
}
