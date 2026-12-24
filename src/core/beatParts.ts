import { barsLabel } from './barLoop';
import { OTHER_BARS, beatFor, drumBars, MOST_SWING, swingLabel, type DrumPlayhead } from './drums';
import type { EffectControls } from './effectControls';
import type { Drums, Song } from './types';

/**
 * A Drums track's beats as a list to pick from (src/ui/song/BeatParts.tsx): one for each section, then the bars
 * outside them, each with the bars of the song it plays in.
 */
export interface BeatPart {
  /** The section's id, or `OTHER_BARS`. */
  key: string;
  /** The section's name, or "Bars outside parts" ("Every bar" in a song with no sections). */
  name: string;
  /** "Verse beat", for the top of the editor. */
  title: string;
  /** "Bars 1 to 8", or how many there are where they aren't in a row. */
  bars: string;
  /** Whether it has no hits at all. */
  silent: boolean;
}

export function beatParts(song: Song, drums: Drums): BeatPart[] {
  const all = drumBars(song);
  const part = (key: string, name: string): BeatPart => {
    const beat = beatFor(drums, key);
    const at = all.flatMap((b, i) => (b.beat === key ? [i] : []));
    const inARow = at.length > 0 && at[at.length - 1]! - at[0]! === at.length - 1;
    const steps = [beat.steps, ...(beat.moreBars ?? []), ...(beat.fill ? [beat.fill] : [])];
    return {
      key,
      name,
      title: key === OTHER_BARS && song.sections.length > 0 ? 'Beat outside parts' : `${key === OTHER_BARS ? 'Song' : name} beat`,
      bars: at.length === 0 ? 'No bars' : inARow ? barsLabel({ first: at[0]!, count: at.length }) : `${at.length} bars`,
      silent: steps.every((s) => Object.values(s).every((row) => (row ?? []).every((v) => v === 0))),
    };
  };
  return [...song.sections.map((s) => part(s.id, s.name)), part(OTHER_BARS, song.sections.length > 0 ? 'Bars outside parts' : 'Every bar')];
}

/** Which bar the song is in: "Playing the Chorus, bar 2 of 4". */
export function playingLine(head: Pick<DrumPlayhead, 'key' | 'bar' | 'inStretch' | 'stretchBars'>, song: Pick<Song, 'sections'>): string {
  if (song.sections.length === 0) return `Playing bar ${head.bar + 1}`;
  const section = song.sections.find((s) => s.id === head.key);
  return `Playing ${section ? `the ${section.name}` : 'the bars outside parts'}, bar ${head.inStretch + 1} of ${head.stretchBars}`;
}

/** A beat's swing as a knob, in steps of 5%. */
export function swingControls(swing: number): EffectControls<number> {
  return {
    knobs: [{ id: 'swing', label: 'Swing', value: swing, min: 0, max: MOST_SWING, from: 0, shown: swingLabel, typed: 'percent', set: (v) => Math.round(v * 20) / 20, reset: () => 0 }],
    choices: [],
  };
}
