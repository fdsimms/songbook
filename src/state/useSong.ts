import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { activeFaderGesture } from '../core/faderTouch';
import { describeStep, EMPTY_HISTORY, recordEdit, redo as redoStep, undo as undoStep, type History } from '../core/history';
import { failureText, unreadSongText } from '../core/failure';
import { NewerSongError, SongGoneError } from '../core/library';
import { OutsideFolderError } from '../core/storedNames';
import { rebaseOnSave } from '../core/merge';
import type { Song } from '../core/types';
import { useApp } from './AppState';

/**
 * A change to the song: a pure function of the song as it is (src/core/song.ts). `now` saves at once
 * rather than shortly after. `history: false` keeps it out of undo, for a recording's take (or anything else
 * that moves a file), which undo can't take back without losing the file (src/core/history.ts).
 */
export type Change = (fn: (s: Song) => Song, opts?: { now?: boolean; history?: boolean; /** Edits with the same number are one Undo. */ group?: number }) => void;

/** A change another device made, put into the open song by a save or by reading it again: the song just before and just after. */
export interface Arrived {
  before: Song;
  after: Song;
}

/** What an undo or redo just did (`describeStep`). */
export interface StepDone {
  kind: 'undo' | 'redo';
  what: string;
  n: number;
}

/**
 * One song, held in state and saved to its file. `change` applies a pure change (src/core/song.ts)
 * at once and saves shortly after, so typing lyrics doesn't write the file on every key. Saves go one
 * at a time, each passing the version last written as its base, so a change the other device saved in
 * between is merged rather than lost (`Library.saveSong`). Coming back to the app reloads the song
 * when nothing is waiting to be saved. Edits can be undone and redone (src/core/history.ts) while
 * the screen is open.
 */
export function useSong(id: string): {
  song: Song | null;
  missing: boolean;
  /** Why the song's file couldn't be read, when it's there and never loaded; null otherwise. `reload` tries again. */
  unread: string | null;
  change: Change;
  undo(): void;
  redo(): void;
  canUndo: boolean;
  canRedo: boolean;
  /** What the next undo and the next redo would take back or put back, null where there is none. For the shake's question. `top` is the step itself, to tell whether it's still the last thing done. */
  next: { undo: string | null; redo: string | null; top: unknown };
  /** The edit the last undo or redo reversed or reapplied, for the toast that says so; `n` is new each time. Null before the first. */
  lastStep: StepDone | null;
  /** Why the last save failed, while it hasn't succeeded since; null once saved. */
  saveError: string | null;
  /** How many saves have succeeded, for what a save writes beside the song (the lyrics History's copies). */
  saves: number;
  /** The last change that came from another device while the song was open, new each time; null before the first. */
  arrived: Arrived | null;
  /** Writes anything waiting, now. Resolves to the song as written, or null when the write failed. */
  flush(): Promise<Song | null>;
  reload(): Promise<void>;
} {
  const { storage, refresh } = useApp();
  const [song, setSong] = useState<Song | null>(null);
  const [missing, setMissing] = useState(false);
  const [unread, setUnread] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saves, setSaves] = useState(0);
  const [arrived, setArrived] = useState<Arrived | null>(null);
  const current = useRef<Song | null>(null);
  const base = useRef<Song | null>(null);
  const dirty = useRef(false);
  /** How many changes there have been, for `reload` to tell one was made while it read the file. */
  const edits = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const history = useRef<History>(EMPTY_HISTORY);
  const [steps, setSteps] = useState({ undo: 0, redo: 0 });
  const [lastStep, setLastStep] = useState<StepDone | null>(null);
  const setHistory = (h: History) => {
    history.current = h;
    setSteps({ undo: h.undo.length, redo: h.redo.length });
  };

  const save = useCallback((): Promise<Song | null> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    let saved: Song | null = null;
    chain.current = chain.current.then(async () => {
      const lib = storage?.library;
      const ours = current.current;
      if (!lib || !ours || !dirty.current) {
        saved = base.current;
        return;
      }
      dirty.current = false;
      try {
        const written = await lib.saveSong(ours, base.current);
        base.current = written;
        saved = written;
        // Show what the merge brought in, keeping anything typed while it was saving.
        if (written !== ours && current.current) {
          const next = rebaseOnSave(ours, written, current.current);
          setArrived({ before: current.current, after: next });
          current.current = next;
          setSong(next);
        }
      } catch (e) {
        // Said on the screen, and tried again shortly (and with the next change); nothing is dropped
        // from the screen. A song deleted on the other device, saved there by a newer Tinpan, or whose file is
        // refused (src/core/storedNames.ts) isn't written over, so isn't retried.
        dirty.current = true;
        setSaveError(failureText("Couldn't save the song.", e));
        if (!(e instanceof SongGoneError || e instanceof NewerSongError || e instanceof OutsideFolderError) && open.current) {
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => void save(), 5000);
        }
        return;
      }
      setSaveError(null);
      setSaves((n) => n + 1);
      void refresh();
    });
    return chain.current.then(() => saved);
  }, [storage, refresh]);

  const reload = useCallback(async () => {
    const lib = storage?.library;
    const before = edits.current;
    // A save still being written would be read back as it was before it, and shown in its place.
    await chain.current;
    if (!lib || dirty.current) return;
    try {
      const loaded = await lib.loadSong(id);
      // Changed here while the file was read, so what was read is from before that change. Not by `dirty`
      // alone: a change saved at once (an undo, a recording) is no longer waiting, only being written.
      // Its save merges anything the other device changed.
      if (dirty.current || edits.current !== before) return;
      if (!loaded) {
        setUnread(null);
        setMissing(true);
        return;
      }
      if (current.current) setArrived({ before: current.current, after: loaded });
      current.current = loaded;
      base.current = loaded;
      setSong(loaded);
      setMissing(false);
      setUnread(null);
    } catch (e) {
      // A song already on the screen stays there when reading it again fails (coming back to the app
      // with iCloud not answering yet).
      if (!current.current) setUnread(unreadSongText(e));
    }
  }, [storage, id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
      else void save();
    });
    return () => sub.remove();
  }, [reload, save]);

  // Leaving the screen saves what's waiting, once: a save that fails after that isn't tried again
  // every five seconds for a screen that's gone.
  const open = useRef(true);
  useEffect(
    () => () => {
      open.current = false;
    },
    [],
  );
  useEffect(() => () => void save(), [save]);

  const apply = useCallback(
    (next: Song, now: boolean) => {
      current.current = next;
      edits.current++;
      dirty.current = true;
      setSong(next);
      if (now) void save();
      else {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void save(), 600);
      }
    },
    [save],
  );

  const change = useCallback<Change>(
    (fn, opts) => {
      const prev = current.current;
      if (!prev) return;
      const next = fn(prev);
      if (next === prev) return;
      if (opts?.history !== false) setHistory(recordEdit(history.current, prev, next, Date.now(), opts?.group ?? activeFaderGesture()));
      apply(next, !!opts?.now);
    },
    [apply],
  );

  const undo = useCallback(() => {
    const cur = current.current;
    const step = history.current.undo[history.current.undo.length - 1];
    const done = cur ? undoStep(history.current, cur, new Date()) : null;
    if (!done) return;
    setHistory(done.history);
    setLastStep((p) => ({ kind: 'undo', what: describeStep(step.before, step.after), n: (p?.n ?? 0) + 1 }));
    apply(done.song, true);
  }, [apply]);

  const redo = useCallback(() => {
    const cur = current.current;
    const step = history.current.redo[history.current.redo.length - 1];
    const done = cur ? redoStep(history.current, cur, new Date()) : null;
    if (!done) return;
    setHistory(done.history);
    setLastStep((p) => ({ kind: 'redo', what: describeStep(step.before, step.after), n: (p?.n ?? 0) + 1 }));
    apply(done.song, true);
  }, [apply]);

  // `steps` changes with every history change, so this is current whenever it's read in a render.
  const nextUndo = history.current.undo[history.current.undo.length - 1];
  const nextRedo = history.current.redo[history.current.redo.length - 1];
  const next = {
    undo: nextUndo ? describeStep(nextUndo.before, nextUndo.after) : null,
    redo: nextRedo ? describeStep(nextRedo.before, nextRedo.after) : null,
    top: nextUndo ?? null,
  };
  return { song, missing, unread, saveError, saves, arrived, change, undo, redo, canUndo: steps.undo > 0, canRedo: steps.redo > 0, next, lastStep, flush: save, reload };
}
