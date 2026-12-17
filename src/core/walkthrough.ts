import type { SFSymbol } from 'expo-symbols';

/**
 * The first-run walkthrough: one screen per step from an idea to a shared mix, each naming the button
 * it means. Whether to open it by itself, and what each step says, are decided here so they can be
 * tested; src/ui/screens/Walkthrough.tsx only draws them. The words name buttons as they are labeled
 * in the app ("Record an idea", "Takes", "Add audio track"), so a change to one of those labels is a change
 * here too (tests/core/walkthrough.test.ts keeps the list of names).
 */

export interface WalkthroughStep {
  id: 'idea' | 'song' | 'lyrics' | 'take' | 'layer' | 'share';
  /** The step's heading: what to do. */
  title: string;
  /** The button or tab it means, written as the app labels it. */
  button: string;
  /** Where that button is, so the person can find it. */
  where: string;
  /** What happens, in one or two sentences. */
  text: string;
  /** An SF Symbol for the picture, with a plain character for where symbols aren't drawn. */
  icon: SFSymbol;
  fallback: string;
}

export const WALKTHROUGH_STEPS: readonly WalkthroughStep[] = [
  {
    id: 'idea',
    title: 'Record an idea',
    button: 'Record an idea',
    where: 'At the bottom of the song list',
    text: 'Hum a melody or say a line before it is gone. It is saved to Scraps, the tray at the top of the song list, and you can put it in a song later.',
    icon: 'mic.fill',
    fallback: '●',
  },
  {
    id: 'song',
    title: 'Make it a song',
    button: 'New song',
    where: 'At the bottom of the song list',
    text: 'A song keeps its words and recordings together. Give it a title. A scrap you saved can be put into it from the Scraps chip on the Lyrics tab.',
    icon: 'square.and.pencil',
    fallback: '✎',
  },
  {
    id: 'lyrics',
    title: 'Write the lyrics with chords',
    button: 'Lyrics',
    where: 'The first tab of a song',
    text: 'Type the words, and put a chord in brackets right before the syllable it falls on, like [G]Hello [C]there. The chord sheet shows them above the words.',
    icon: 'text.alignleft',
    fallback: '≡',
  },
  {
    id: 'take',
    title: 'Record a take',
    button: 'Record',
    where: 'On the Takes tab, the round button at the bottom',
    text: 'Every recording for the song is kept as a take, so you can record it again and compare. Star the one you like best.',
    icon: 'waveform',
    fallback: '∿',
  },
  {
    id: 'layer',
    title: 'Add a layer over it',
    button: 'Add audio track',
    where: 'On the Tracks tab',
    text: 'Put a take on a track, then add another track and record on top of it while the first one plays. Each track has its own volume and effects.',
    icon: 'square.stack.3d.up',
    fallback: '☰',
  },
  {
    id: 'share',
    title: 'Share the mix',
    button: 'Share',
    where: 'On the Tracks tab',
    text: 'Share opens a panel with Share mix, which puts every track into one audio file you can send to anyone. Settings can open this walkthrough again.',
    icon: 'square.and.arrow.up',
    fallback: '↑',
  },
];

/**
 * Whether the app opens the walkthrough by itself. Only once per device: not seen yet and the song
 * list has been read, however many songs it holds (it can be skipped, and someone who imports songs
 * first still gets the tour). Never in the web preview, whose sample song would be hidden behind it;
 * Settings still opens it there.
 */
export function shouldShowWalkthrough({ seen, listed, web }: { seen: boolean; listed: boolean; web: boolean }): boolean {
  return !seen && listed && !web;
}

/** The step at `index`, kept inside the list. */
export function stepAt(index: number): WalkthroughStep {
  return WALKTHROUGH_STEPS[Math.max(0, Math.min(WALKTHROUGH_STEPS.length - 1, Math.round(index)))];
}

/** "Step 2 of 6", for the line above a step. */
export function stepCount(index: number): string {
  return `Step ${Math.max(0, Math.min(WALKTHROUGH_STEPS.length - 1, Math.round(index))) + 1} of ${WALKTHROUGH_STEPS.length}`;
}
