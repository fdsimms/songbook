/**
 * Notes shown once, at the place they're about, until the person taps "Got it" (`Settings.hintsSeen`, per
 * device). What each says and when it shows are here so they can be tested; src/ui/HintNote.tsx draws them.
 * They name buttons as the app labels them, so a change to a label is a change here too.
 */

/** The song tabs' notes. */
export type SongHintId = 'trackButtons' | 'sampleLyrics' | 'sampleTakes' | 'sampleTracks';
/** Ear training's, whose words give an example in the key being played (`earHint`, src/core/earNumbers.ts). */
export type EarHintId = 'earNotes' | 'earChords' | 'earFlats';
export type HintId = SongHintId | EarHintId;

export interface Hint {
  title?: string;
  /** One fact a line. `strong` is the start of the line in bold (a button's letter). */
  lines: { strong?: string; text: string }[];
}

export const HINTS: Record<SongHintId, Hint> = {
  trackButtons: {
    lines: [
      { strong: 'M', text: 'mutes a track.' },
      { strong: 'S', text: 'plays only that track.' },
      { strong: 'The red dot', text: 'records onto it.' },
    ],
  },
  sampleLyrics: {
    title: 'Try it: put a chord over a word',
    lines: [{ text: 'Tap Write, then type a chord in brackets right before a word, like [G]. Tap the check mark and it shows above the word.' }],
  },
  sampleTakes: {
    title: 'Try it: record a take',
    lines: [{ text: 'Tap the red button and sing over the song. Every recording is kept here.' }],
  },
  sampleTracks: {
    title: 'Try it: change how it sounds',
    lines: [{ text: 'Tap Play, then tap a track at the left to change its volume and effects while it plays.' }],
  },
};

const EAR_IDS: Record<EarHintId, true> = { earNotes: true, earChords: true, earFlats: true };
const IDS = [...Object.keys(HINTS), ...Object.keys(EAR_IDS)] as HintId[];

export function parseHintsSeen(raw: unknown): HintId[] {
  return Array.isArray(raw) ? IDS.filter((id) => raw.includes(id)) : [];
}

export function withHintSeen(seen: readonly HintId[], id: HintId): HintId[] {
  return seen.includes(id) ? [...seen] : [...seen, id];
}

/** The one note a song's tab shows now: the sample song's first, then the tab's own, never two at once. */
export function songHint(tab: 'lyrics' | 'takes' | 'tracks', song: { sample: boolean; tracks: number; mixer?: boolean }, seen: readonly HintId[]): SongHintId | null {
  const sample: SongHintId = tab === 'lyrics' ? 'sampleLyrics' : tab === 'takes' ? 'sampleTakes' : 'sampleTracks';
  if (song.sample && !seen.includes(sample) && !(tab === 'tracks' && song.mixer)) return sample;
  // The mixer's strips don't have the red dot.
  if (tab === 'tracks' && !song.mixer && song.tracks > 0 && !seen.includes('trackButtons')) return 'trackButtons';
  return null;
}
