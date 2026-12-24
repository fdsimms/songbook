import { useColors, useIsDark } from '../theme';

/** The empty squares of a step grid (a beat's, the notes'): two shades, for one group of steps and the next, and the column the song is on. */
export function useStepShades(): { group: (index: number) => string; now: string } {
  const c = useColors();
  const dark = useIsDark();
  const shades = dark ? [c.fill, c.surface] : [c.hover, c.fill];
  return { group: (index) => shades[index % 2]!, now: dark ? c.raised : c.well };
}
