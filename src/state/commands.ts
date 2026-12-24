import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { CommandOffer, CommandSpec } from '../core/commands';
import type { SongTarget } from '../core/songSearch';
import type { Song } from '../core/types';

/**
 * What Spotlight's commands do (src/core/commands.ts). A screen calls `useCommands` with what it can do
 * while it shows, the way it registers its keys with `useKeyCommands`; Spotlight reads the commands of
 * every screen registered (`useLiveCommands`). The open song also hands over itself, how to change it
 * (for "tempo 92") and how to go to a part of it (src/core/songSearch.ts), and the Tracks tab says which
 * track is picked, for that track's commands and "volume -6".
 */

export interface Command extends CommandSpec {
  run(): void;
}

/** The open song: what it is now, how to change it (through the song's own `change`, so ⌘Z undoes it too) and how to go to a part of it. */
export interface SongValues {
  song: Song;
  /** Makes the offer's change, asking first where it needs an answer (what a tempo does with recordings), and calls `applied` once it's made, with what takes it back. */
  apply(offer: CommandOffer, applied: (undo: () => void) => void): void;
  open(target: SongTarget): void;
}

interface Entry {
  owner: number;
  commands: Command[];
  values: SongValues | null;
  track: string | null;
}

export interface LiveCommands {
  commands: Command[];
  values: SongValues | null;
  /** The track picked on the Tracks tab, if one is. */
  track: string | null;
}

let entries: Entry[] = [];
let nextOwner = 1;
let snapshot: LiveCommands = { commands: [], values: null, track: null };
const listeners = new Set<() => void>();

function publish() {
  // A screen registered later (the one on top) wins an id.
  const byId = new Map<string, Command>();
  for (const e of entries) for (const c of e.commands) byId.set(c.id, c);
  const values = [...entries].reverse().find((e) => e.values)?.values ?? null;
  const track = [...entries].reverse().find((e) => e.track)?.track ?? null;
  snapshot = { commands: [...byId.values()], values, track };
  for (const l of listeners) l();
}

const versions = new WeakMap<object, number>();
let nextVersion = 1;
function versionOf(song: Song): number {
  let v = versions.get(song);
  if (v === undefined) versions.set(song, (v = nextVersion++));
  return v;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Offers these commands to Spotlight while `active` (and the component is mounted). `run` and `apply`
 * always call the latest functions passed, so a command acts on the screen as it is now.
 */
export function useCommands(commands: Command[], opts: { active?: boolean; values?: SongValues | null; track?: string | null } = {}): void {
  const { active = true, values = null, track = null } = opts;
  const latest = useRef({ commands, values });
  latest.current = { commands, values };
  // Only what Spotlight shows matters for registering; what a command does is read from `latest` when it
  // runs. Every change to a song is a new object, so a song is told apart by which object it is.
  const signature = JSON.stringify([commands.map(({ run: _run, ...spec }) => spec), values ? versionOf(values.song) : null, track]);
  useEffect(() => {
    if (!active) return;
    const owner = nextOwner++;
    const wrapped = latest.current.commands.map((c) => ({ ...c, run: () => latest.current.commands.find((now) => now.id === c.id)?.run() }));
    const song = latest.current.values?.song;
    const entry: Entry = {
      owner,
      commands: wrapped,
      values: song ? { song, apply: (offer, applied) => latest.current.values?.apply(offer, applied), open: (target) => latest.current.values?.open(target) } : null,
      track,
    };
    entries = [...entries, entry];
    publish();
    return () => {
      entries = entries.filter((e) => e.owner !== owner);
      publish();
    };
  }, [signature, active]);
}

/** Every command offered now, and the open song's values when a song screen is showing. */
export function useLiveCommands(): LiveCommands {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}
