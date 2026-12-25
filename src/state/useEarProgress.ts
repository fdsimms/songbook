import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { mergeProgress, recordAnswer, setStep, type EarMode, type EarProgress, type Finished } from '../core/ear';
import { failureText } from '../core/failure';
import { newId } from '../core/id';
import { useApp } from './AppState';

/**
 * Ear training's progress (src/core/ear.ts), read again when the app comes back (the Mac may have
 * answered some), changed at once on screen and saved behind, one save at a time. Each save merges with
 * the file (`Library.saveEarProgress`), so the other device's answers are kept.
 */
export function useEarProgress(): {
  progress: EarProgress | null;
  /** Adds an answer; the step, when it finished it. */
  answer(mode: EarMode, step: number, right: boolean): Finished | null;
  pickStep(mode: EarMode, step: number): void;
  message: string | null;
} {
  const { storage } = useApp();
  const [progress, setProgress] = useState<EarProgress | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const current = useRef<EarProgress | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());

  const show = useCallback((p: EarProgress) => {
    current.current = p;
    setProgress(p);
  }, []);

  const reload = useCallback(async () => {
    if (!storage) return;
    const loaded = await storage.library.loadEarProgress();
    show(current.current ? mergeProgress(current.current, loaded) : loaded);
  }, [storage, show]);

  useEffect(() => {
    void reload();
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void reload());
    return () => sub.remove();
  }, [reload]);

  const save = useCallback(() => {
    chain.current = chain.current.then(async () => {
      const p = current.current;
      if (!storage || !p) return;
      try {
        const saved = await storage.library.saveEarProgress(p);
        // Answers given while it saved are in `current`; the merge keeps them.
        show(mergeProgress(current.current ?? saved, saved));
        setMessage(null);
      } catch (e) {
        setMessage(failureText("Couldn't save your progress.", e));
      }
    });
  }, [storage, show]);

  const answer = useCallback(
    (mode: EarMode, step: number, right: boolean) => {
      const p = current.current;
      if (!p) return null;
      const now = new Date();
      const out = recordAnswer(p, mode, step, right, now, newId(now));
      show(out.progress);
      save();
      return out.finished;
    },
    [show, save],
  );

  const pickStep = useCallback(
    (mode: EarMode, step: number) => {
      const p = current.current;
      if (!p) return;
      show(setStep(p, mode, step, new Date()));
      save();
    },
    [show, save],
  );

  return { progress, answer, pickStep, message };
}
