import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { CommandSpec, OfferSong, SongChanges } from '../core/commands';

/**
 * What Spotlight's commands do (src/core/commands.ts). A screen calls `useCommands` with what it can do
 * while it shows, the way it registers its keys with `useKeyCommands`; Spotlight reads the commands of
 * every screen registered (`useLiveCommands`). The open song also hands over its tempo, key and capo and
 * how to change them, for "tempo 92".
 */

export interface Command extends CommandSpec {
  run(): void;
}

/** The open song, for offers: what it is now and how to change it (through the song's own `change`, so ⌘Z undoes it too). */
export interface SongValues {
  song: OfferSong;
  apply(changes: SongChanges): void;
}

interface Entry {
  owner: number;
  commands: Command[];
  values: SongValues | null;
}

export interface LiveCommands {
  commands: Command[];
  values: SongValues | null;
}

let entries: Entry[] = [];
let nextOwner = 1;
let snapshot: LiveCommands = { commands: [], values: null };
const listeners = new Set<() => void>();

function publish() {
  // A screen registered later (the one on top) wins an id.
  const byId = new Map<string, Command>();
  for (const e of entries) for (const c of e.commands) byId.set(c.id, c);
  const values = [...entries].reverse().find((e) => e.values)?.values ?? null;
  snapshot = { commands: [...byId.values()], values };
  for (const l of listeners) l();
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
export function useCommands(commands: Command[], opts: { active?: boolean; values?: SongValues | null } = {}): void {
  const { active = true, values = null } = opts;
  const latest = useRef({ commands, values });
  latest.current = { commands, values };
  // Only what Spotlight shows matters for registering; what a command does is read from `latest` when it runs.
  const signature = JSON.stringify([commands.map(({ run: _run, ...spec }) => spec), values?.song ?? null]);
  useEffect(() => {
    if (!active) return;
    const owner = nextOwner++;
    const wrapped = latest.current.commands.map((c) => ({ ...c, run: () => latest.current.commands.find((now) => now.id === c.id)?.run() }));
    const song = latest.current.values?.song;
    const entry: Entry = { owner, commands: wrapped, values: song ? { song, apply: (changes) => latest.current.values?.apply(changes) } : null };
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
