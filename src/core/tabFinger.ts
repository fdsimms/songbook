import { newId } from './id';
import { MOST_FRET, STRINGS, cellOf, firstSlot, slotSeconds, slotsPerBar, sortTab, startAt, type Tuning } from './tab';
import type { Song, TabNote } from './types';

/**
 * Putting notes on the neck: which string and fret plays each pitch, so a Keys track's notes or the notes
 * heard in a recording can be written as tab (src/state/tabFromTrack.ts). A pitch can usually be played
 * on several strings; the choice that keeps the hand where it was wins, with a small lean toward the low
 * frets. Notes that land in the same slot are a chord, played on different strings. Nothing here sounds
 * or reads a file: it is pitches in, a tab's notes out, and it says what it left out.
 */

export interface PitchedNote {
  /** Seconds from the song's start. */
  start: number;
  /** A MIDI number, as sounding (the capo is taken off here). */
  pitch: number;
}

export interface Fingered {
  notes: TabNote[];
  /** Notes below the lowest string or past the top fret: left out. */
  outOfRange: number;
  /** Notes that fell on a string already used in the same slot: left out. */
  crowded: number;
}

interface Choice {
  string: number;
  fret: number;
}

/** The most fingerings kept for a slot while the best path is found: enough to choose between, few enough to stay quick. */
const BEAM = 12;
/** How much a fret's height adds to a choice, against a fret of hand movement. */
const LOW_FRET_LEAN = 0.05;

/** Every string and fret that plays `pitch`, with the capo on `capo`. */
export function choicesFor(tuning: Tuning, capo: number, pitch: number): Choice[] {
  const out: Choice[] = [];
  for (let string = 0; string < STRINGS; string++) {
    const fret = pitch - capo - tuning.open[string];
    if (fret >= 0 && fret <= MOST_FRET) out.push({ string, fret });
  }
  return out;
}

/** Where the hand sits for some choices: the middle of the fretted notes, or null when all are open strings. */
function positionOf(choices: readonly Choice[]): number | null {
  const fretted = choices.filter((c) => c.fret > 0);
  return fretted.length === 0 ? null : fretted.reduce((sum, c) => sum + c.fret, 0) / fretted.length;
}

/** How awkward a fingering is on its own: the reach between its fretted notes and how high it sits. */
function holdCost(choices: readonly Choice[]): number {
  const fretted = choices.filter((c) => c.fret > 0).map((c) => c.fret);
  const reach = fretted.length > 1 ? Math.max(...fretted) - Math.min(...fretted) : 0;
  return (reach > 4 ? 100 : reach) + LOW_FRET_LEAN * choices.reduce((sum, c) => sum + c.fret, 0);
}

/** Every way to play `pitches` together on different strings, the easiest `BEAM` first. */
function fingerings(tuning: Tuning, capo: number, pitches: readonly number[]): Choice[][] {
  let partial: Choice[][] = [[]];
  for (const pitch of pitches) {
    const options = choicesFor(tuning, capo, pitch);
    const next: Choice[][] = [];
    for (const held of partial) for (const o of options) if (!held.some((h) => h.string === o.string)) next.push([...held, o]);
    // Cut as it grows, so a six-note chord doesn't build every combination.
    partial = next.sort((a, b) => holdCost(a) - holdCost(b)).slice(0, BEAM * 4);
  }
  return partial.sort((a, b) => holdCost(a) - holdCost(b)).slice(0, BEAM);
}

/**
 * The notes as tab: put on the song's grid (two to a beat), grouped by the slot they land in, and fingered so the hand moves least.
 * A song with no tempo has no grid, so nothing is written.
 */
export function fingerNotes(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, tuning: Tuning, capo: number, notes: readonly PitchedNote[], now: Date): Fingered {
  const result: Fingered = { notes: [], outOfRange: 0, crowded: 0 };
  if (slotSeconds(song) === 0) return result;
  const per = slotsPerBar(song);
  // Notes by slot, in time order, each pitch once.
  const slots = new Map<number, number[]>();
  for (const n of [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch)) {
    const pitch = Math.round(n.pitch);
    if (choicesFor(tuning, capo, pitch).length === 0) {
      result.outOfRange++;
      continue;
    }
    const at = cellOf(song, n.start);
    // A note at the very start of a song with a pickup can round to a slot before it: it takes the first after.
    const key = Math.max(firstSlot(song), at.bar * per + at.slot);
    const held = slots.get(key) ?? [];
    if (held.includes(pitch)) result.crowded++;
    else slots.set(key, [...held, pitch]);
  }

  const keys = [...slots.keys()].sort((a, b) => a - b);
  // The best way to finger each slot given the one before it: cost so far, and where it came from.
  let previous: { choices: Choice[]; cost: number; from: number }[] = [];
  const layers: (typeof previous)[] = [];
  let hand: (number | null)[] = [];
  for (const key of keys) {
    let options = fingerings(tuning, capo, slots.get(key)!);
    if (options.length === 0) {
      // Pitches that can't all be held at once: the lowest ones that can, the rest left out.
      const pitches = slots.get(key)!;
      const kept: number[] = [];
      for (const p of pitches) if (fingerings(tuning, capo, [...kept, p]).length > 0) kept.push(p);
      result.crowded += pitches.length - kept.length;
      options = fingerings(tuning, capo, kept);
    }
    const layer = options.map((choices) => {
      if (previous.length === 0) return { choices, cost: holdCost(choices), from: -1 };
      const here = positionOf(choices);
      let best = { cost: Infinity, from: -1 };
      previous.forEach((p, i) => {
        const was = hand[i];
        const move = here === null || was === null ? 0 : Math.abs(here - was);
        const cost = p.cost + move;
        if (cost < best.cost) best = { cost, from: i };
      });
      return { choices, cost: best.cost + holdCost(choices), from: best.from };
    });
    // The hand's place after each option: where it was when this one is all open strings.
    const prevHand = hand;
    hand = layer.map((l) => positionOf(l.choices) ?? (l.from >= 0 ? prevHand[l.from] : null));
    layers.push(layer);
    previous = layer;
  }

  // Back from the cheapest last fingering.
  let at = previous.length === 0 ? -1 : previous.reduce((best, p, i) => (p.cost < previous[best].cost ? i : best), 0);
  const chosen: Choice[][] = [];
  for (let i = layers.length - 1; i >= 0 && at >= 0; i--) {
    chosen[i] = layers[i][at].choices;
    at = layers[i][at].from;
  }
  keys.forEach((key, i) => {
    for (const c of chosen[i] ?? []) result.notes.push({ id: newId(now), start: startAt(song, 0, key), string: c.string, fret: c.fret });
  });
  result.notes = sortTab(result.notes);
  return result;
}
