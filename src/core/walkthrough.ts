import type { SongColorKey } from './songColor';

/**
 * How Tinpan works (in Settings): one screen per step from an idea to a shared mix, each naming the button
 * it means. A new device starts with a song to try instead (src/core/sampleSong.ts). What each step says is here so it can be
 * tested; src/ui/screens/Walkthrough.tsx only draws them, each with a picture (src/ui/WalkthroughPicture.tsx). The words name buttons as they are labeled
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
  /** The color its picture and its page dot are in. */
  color: SongColorKey;
}

export const WALKTHROUGH_STEPS: readonly WalkthroughStep[] = [
  {
    id: 'idea',
    title: 'Record an idea',
    button: 'Record an idea',
    where: 'At the bottom of the song list',
    text: 'Hum a melody or say a line before it is gone. It is saved to Scraps, and you can put it in a song later.',
    color: 'ember',
  },
  {
    id: 'song',
    title: 'Make it a song',
    button: 'New song',
    where: 'At the top of the song list',
    text: 'A song keeps its words and recordings together. Give it a title. A scrap you saved can be put into it from Scraps, under View on the Lyrics tab.',
    color: 'plum',
  },
  {
    id: 'lyrics',
    title: 'Write the lyrics with chords',
    button: 'Lyrics',
    where: 'The first tab of a song',
    text: 'Tap the page and type the words. To put a chord over a word, tap the word, then tap Chords and pick one. You can also type it in brackets before the word, like [G].',
    color: 'moss',
  },
  {
    id: 'take',
    title: 'Record a take',
    button: 'Record a take',
    where: 'On the Takes tab, the red button at the bottom',
    text: 'Every recording for the song is kept as a take, so you can record it again and compare. Star the one you like best.',
    color: 'ochre',
  },
  {
    id: 'layer',
    title: 'Add a layer over it',
    button: 'Add audio track',
    where: 'On the Tracks tab',
    text: 'Put a take on a track, then add another track and record on top of it while the first one plays. Each track has its own volume and effects.',
    color: 'ocean',
  },
  {
    id: 'share',
    title: 'Share the mix',
    button: 'Share',
    where: 'On the Tracks tab',
    text: 'Share opens a panel with Share mix, which puts every track into one audio file you can send to anyone.',
    color: 'teal',
  },
];

/** The step at `index`, kept inside the list. */
export function stepAt(index: number): WalkthroughStep {
  return WALKTHROUGH_STEPS[Math.max(0, Math.min(WALKTHROUGH_STEPS.length - 1, Math.round(index)))];
}

/** "Step 2 of 6", for the line above a step. */
export function stepCount(index: number): string {
  return `Step ${Math.max(0, Math.min(WALKTHROUGH_STEPS.length - 1, Math.round(index))) + 1} of ${WALKTHROUGH_STEPS.length}`;
}

/** What a picture is drawn on, before it's made to fit (`pictureFit`). */
export const PICTURE = { width: 342, height: 296 } as const;

/** The most of the page a picture takes, in height, so the words under it show without scrolling. */
const PICTURE_SHARE = 0.5;
/** The largest a picture is drawn, on an iPad. */
const PICTURE_MOST = 1.35;
/** A page shorter and at least this wide (a phone turned sideways) has the picture beside the words. */
const BESIDE = { below: 380, from: 520 } as const;
/** The share of the page's width a picture beside the words has. */
export const PICTURE_BESIDE = 0.46;

/** How large to draw a step's picture on a page of this size, and whether it goes beside the words instead of over them. */
export function pictureFit(page: { width: number; height: number }): { scale: number; beside: boolean } {
  const beside = page.height < BESIDE.below && page.width >= BESIDE.from;
  const [width, height] = beside ? [page.width * PICTURE_BESIDE, page.height] : [page.width, page.height * PICTURE_SHARE];
  return { beside, scale: Math.max(0, Math.min(PICTURE_MOST, width / PICTURE.width, height / PICTURE.height)) };
}

/** How high the ball over a step's button is, from 0 on it to 1 at the top, `u` of the way through a bounce. */
export function bounceHeight(u: number): number {
  'worklet';
  return 4 * u * (1 - u);
}

/** How much of a recording in a picture shows, `u` of the way through its loop: it grows as if it were being recorded, then stays a moment before starting over. */
export function recorded(u: number): number {
  'worklet';
  return Math.min(1, u / 0.8);
}

/** Made-up levels for a picture's waveform, the same each time for the same `kind`: phrases, louder in the middle, with quieter bars among them. */
export function pictureLevels(kind: number, count: number): number[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    const wobble = Math.sin((i + 9 + kind * 17) * 127.1 + 3.7) * 43758.5453;
    const phrase = Math.sin(Math.PI * (((i / count) * 3 + kind * 0.3) % 1));
    const height = (0.35 + 0.65 * (wobble - Math.floor(wobble))) * (0.55 + 0.45 * phrase);
    // Squared, since a waveform draws a level by its square root (src/ui/Waveform.tsx).
    return Math.max(0.12, height) ** 2;
  });
}
