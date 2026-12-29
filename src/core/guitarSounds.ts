import type { AmpKind } from './amp';
import { DEFAULT_EFFECTS, reverbSpaceOf } from './effects';
import type { ReverbKind, TrackEffects } from './types';

/**
 * The sounds the Guitar tab comes with (src/core/guitar.ts): each an amp with its knobs set and the effects that go with it.
 * They're ordinary effects, all changeable afterward, and starting points nobody has tuned by ear on a real guitar yet.
 */
export interface GuitarSound {
  /** Its track's id in the guitar's song. */
  id: string;
  name: string;
  /** Which of the tracks' colors it has (`Track.color`). */
  color: number;
  effects: TrackEffects;
}

/** Every track the guitar plays through starts with this, which is how the engine tells its plugins from a song's (Guitar.swift `owns`). */
export const GUITAR_TRACK = 'guitar-';

/** An amp's knobs, 0 to 100 as they're shown: drive, bass, mid, treble, volume. */
type Knobs = [number, number, number, number, number];

function amp(kind: AmpKind, [drive, bass, mid, treble, volume]: Knobs): Pick<TrackEffects, 'amp'> {
  return { amp: { on: true, kind, drive: drive / 100, bass: bass / 100, mid: mid / 100, treble: treble / 100, volume: volume / 100 } };
}

const reverb = (kind: ReverbKind, amount: number): Pick<TrackEffects, 'reverb'> => ({ reverb: { on: true, amount, ...reverbSpaceOf(kind) } });
const echo = (beats: number, repeats: number, amount: number): Pick<TrackEffects, 'echo'> => ({ echo: { on: true, beats, repeats, amount } });

const sound = (id: string, name: string, color: number, ...parts: Partial<TrackEffects>[]): GuitarSound => ({
  id: GUITAR_TRACK + id,
  name,
  color,
  effects: Object.assign({}, DEFAULT_EFFECTS, ...parts) as TrackEffects,
});

export const GUITAR_SOUNDS: readonly GuitarSound[] = [
  sound('clean', 'Clean', 3, amp('clean', [15, 50, 45, 60, 60]), reverb('room', 0.25)),
  sound('crunch', 'Crunch', 0, amp('crunch', [45, 50, 60, 55, 55]), reverb('room', 0.2)),
  sound('lead', 'Lead', 4, amp('lead', [75, 45, 65, 55, 50]), echo(0.75, 0.35, 0.25), reverb('hall', 0.2)),
  // As short and as few as an echo here goes: one repeat, close behind the note.
  sound('slapback', 'Slapback', 2, amp('clean', [25, 45, 55, 65, 60]), echo(0.5, 0, 0.35)),
  sound('ambient', 'Ambient', 1, amp('clean', [10, 50, 40, 55, 60]), { chorus: { on: true, amount: 0.35, speed: 'twoBars' } }, echo(0.75, 0.5, 0.4), reverb('cathedral', 0.65)),
  sound('surf', 'Surf', 5, amp('clean', [20, 40, 45, 70, 60]), { tremolo: { on: true, amount: 0.5, beats: 0.5, choppy: false } }, reverb('plate', 0.5)),
];
