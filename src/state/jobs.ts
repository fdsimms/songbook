import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useSyncExternalStore } from 'react';
import { newId } from '../core/id';
import { clearFinished, dropJob, endJob, markAllRead, markRead, progressJob, runningJobs, startJob, type Job, type JobKind } from '../core/jobs';

/**
 * The list of background work (src/core/jobs.ts), kept outside every screen so a take's row, the bar
 * under the screens and the Activity screen all read the same thing, and so work started from a screen
 * that has since closed still reports. Held for the session: it starts empty when the app opens.
 * While anything runs the screen is kept awake, because iOS pauses this work once the app isn't showing.
 */

let jobs: Job[] = [];
const listeners = new Set<() => void>();
/** Jobs whose Stop was pressed, which the work checks between pieces. */
const stopped = new Set<string>();

function set(next: Job[]): void {
  const wasRunning = runningJobs(jobs).length > 0;
  jobs = next;
  const running = runningJobs(jobs).length > 0;
  if (running && !wasRunning) void activateKeepAwakeAsync('jobs').catch(() => undefined);
  if (!running && wasRunning) void deactivateKeepAwake('jobs').catch(() => undefined);
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Every job, newest first (when it started). */
export function useJobs(): readonly Job[] {
  return useSyncExternalStore(subscribe, () => jobs);
}

export interface RunningJob {
  /** Reports how far along it is, 0 to 1. */
  progress(done: number): void;
  /** True once Stop was pressed. */
  stopped(): boolean;
  /** It finished. */
  finish(): void;
  /** It couldn't be made; `reason` is shown on Activity. */
  fail(reason: string): void;
  /** It was stopped: taken off the list without a word. */
  cancel(): void;
}

export interface JobSpec {
  kind: JobKind;
  songId: string;
  songTitle: string;
  takeId: string;
  takeName: string;
  stoppable: boolean;
}

/** Puts a job on the list as running. Whoever runs the work calls `finish`, `fail` or `cancel` once. */
export function beginJob(spec: JobSpec): RunningJob {
  const id = newId();
  set(startJob(jobs, { ...spec, id, startedAt: Date.now() }));
  const end = (outcome: { failed: string } | null) => {
    stopped.delete(id);
    set(endJob(jobs, id, outcome, Date.now()));
  };
  return {
    progress: (done) => set(progressJob(jobs, id, done)),
    stopped: () => stopped.has(id),
    finish: () => end(null),
    fail: (reason) => end({ failed: reason }),
    cancel: () => {
      stopped.delete(id);
      set(dropJob(jobs, id));
    },
  };
}

/** Asks a running job to stop; the work notices at its next check. */
export function stopJob(id: string): void {
  if (jobs.some((j) => j.id === id && j.state === 'running' && j.stoppable)) {
    stopped.add(id);
  }
}

export function readAllJobs(): void {
  set(markAllRead(jobs));
}

export function readJob(id: string): void {
  set(markRead(jobs, id));
}

export function clearJobs(): void {
  set(clearFinished(jobs));
}
