import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useSyncExternalStore } from 'react';
import { errorDetail } from '../core/failure';
import { newId } from '../core/id';
import { clearFinished, dropJob, isAutomatic, endJob, markAllRead, markRead, progressJob, runningJobs, startJob, type Job, type JobKind } from '../core/jobs';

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

export function getJobs(): readonly Job[] {
  return jobs;
}

export function subscribeJobs(listener: () => void): () => void {
  return subscribe(listener);
}

/** Puts the list in place of what's there: the entries read back at launch (src/state/useActivityFile.ts). */
export function replaceJobs(next: Job[]): void {
  set(next);
}

/** Every job, newest first (when it started). */
export function useJobs(): readonly Job[] {
  return useSyncExternalStore(subscribe, () => jobs);
}

export interface RunningJob {
  /** Its id on the list. */
  id: string;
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
  takeId: string | null;
  target: string;
  tab: 'takes' | 'layers';
  stoppable: boolean;
}

/** Puts a job on the list as running. Whoever runs the work calls `finish`, `fail` or `cancel` once. */
export function beginJob(spec: JobSpec): RunningJob {
  const id = newId();
  set(startJob(jobs, { ...spec, id, startedAt: Date.now() }));
  const drop = () => {
    stopped.delete(id);
    set(dropJob(jobs, id));
  };
  const end = (outcome: { failed: string } | null) => {
    stopped.delete(id);
    set(endJob(jobs, id, outcome, Date.now()));
  };
  return {
    id,
    progress: (done) => set(progressJob(jobs, id, done)),
    stopped: () => stopped.has(id),
    // A pass the app started itself (a track's clean up) leaves nothing to read when it worked.
    finish: () => (isAutomatic(spec.kind) ? drop() : end(null)),
    fail: (reason) => end({ failed: reason }),
    cancel: drop,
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

/**
 * Runs `work` as a job that can't say how far along it is and can't be stopped: it's finished when
 * the work answers ok, and failed with the reason when it doesn't (or throws, which is passed on).
 */
export async function withJob<R extends { ok: boolean }>(spec: Omit<JobSpec, 'stoppable'>, work: () => Promise<R>): Promise<R> {
  const job = beginJob({ ...spec, stoppable: false });
  try {
    const result = await work();
    if (result.ok) job.finish();
    else job.fail('reason' in result ? String(result.reason) : '');
    return result;
  } catch (e) {
    job.fail(errorDetail(e));
    throw e;
  }
}
