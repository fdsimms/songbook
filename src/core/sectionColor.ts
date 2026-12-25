import { withoutNumber } from './follow';
import type { Section } from './types';

/**
 * Which of `count` colors a section's bar over the timeline has (`sectionColors`, src/ui/theme.ts). Sections of one
 * name share it, numbers aside, so both choruses are one color and "Verse 2" is the verse's: the song's shape shows
 * at a glance. Names take the colors in the order they're first played.
 */
export function sectionColorIndexes(sections: readonly Section[], count: number): Map<string, number> {
  const names = playedNames(sections);
  return new Map(sections.map((s) => [s.id, names.indexOf(withoutNumber(s.name)) % count]));
}

/**
 * The same for each heading in the lyrics, by its name (`headings`, in the order they're written), so a verse is one color
 * on the Lyrics tab and over the timeline. A name that isn't on the timeline takes the next color after the ones that are.
 */
export function headingColorIndexes(sections: readonly Section[], headings: readonly string[], count: number): number[] {
  const names = playedNames(sections);
  return headings.map((heading) => {
    const name = withoutNumber(heading);
    if (!names.includes(name)) names.push(name);
    return names.indexOf(name) % count;
  });
}

/** Each name on the timeline once, numbers aside, in the order they're first played. */
function playedNames(sections: readonly Section[]): string[] {
  const names: string[] = [];
  for (const s of [...sections].sort((a, b) => a.start - b.start)) {
    const name = withoutNumber(s.name);
    if (!names.includes(name)) names.push(name);
  }
  return names;
}
