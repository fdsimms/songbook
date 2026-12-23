import { withoutNumber } from './follow';
import type { Section } from './types';

/**
 * Which of `count` colors a section's bar over the timeline has (`sectionColors`, src/ui/theme.ts). Sections of one
 * name share it, numbers aside, so both choruses are one color and "Verse 2" is the verse's: the song's shape shows
 * at a glance. Names take the colors in the order they're first played.
 */
export function sectionColorIndexes(sections: readonly Section[], count: number): Map<string, number> {
  const names: string[] = [];
  const out = new Map<string, number>();
  for (const s of [...sections].sort((a, b) => a.start - b.start)) {
    const name = withoutNumber(s.name);
    if (!names.includes(name)) names.push(name);
    out.set(s.id, names.indexOf(name) % count);
  }
  return out;
}
