/**
 * Background work the person started and may have left the screen of: making a synth, tuned or
 * cleaned version of a take, a pad, writing down the words. Pure bookkeeping (src/state/jobs.ts holds
 * the list and runs the work): what is running, how far along, and what finished or failed, for the
 * bar under the screens, the take's own row and the Activity screen.
 */

export type JobKind = 'synth' | 'pad' | 'tune' | 'clean' | 'writeDown';

export interface Job {
  id: string;
  kind: JobKind;
  songId: string;
  songTitle: string;
  takeId: string;
  takeName: string;
  state: 'running' | 'done' | 'failed';
  /** 0 to 1, or null for work that can't say how far along it is. */
  done: number | null;
  /** Whether Stop is offered: the speech recognizer can't be interrupted. */
  stoppable: boolean;
  startedAt: number;
  endedAt: number | null;
  /** Why it failed. */
  reason: string | null;
  /** False until the person has seen it finish or fail on the Activity screen. */
  read: boolean;
}

/** How many finished entries Activity keeps. */
export const KEEP_FINISHED = 30;

const MAKING: Record<JobKind, string> = {
  synth: 'Making the synth version',
  pad: 'Making the pad',
  tune: 'Making the tuned version',
  clean: 'Making the cleaned version',
  writeDown: 'Writing down the words',
};

const READY: Record<JobKind, string> = {
  synth: 'Synth version is ready',
  pad: 'Pad is ready',
  tune: 'Tuned version is ready',
  clean: 'Cleaned version is ready',
  writeDown: 'Words are written down',
};

const COULDNT: Record<JobKind, string> = {
  synth: "Couldn't make the synth version",
  pad: "Couldn't make the pad",
  tune: "Couldn't make the tuned version",
  clean: "Couldn't make the cleaned version",
  writeDown: "Couldn't write down the words",
};

/** What a job says it's doing, as the bar and the take's row show it. */
export function jobTitle(job: Job): string {
  return job.state === 'running' ? MAKING[job.kind] : job.state === 'done' ? READY[job.kind] : COULDNT[job.kind];
}

export function startJob(jobs: readonly Job[], job: Omit<Job, 'state' | 'done' | 'endedAt' | 'reason' | 'read'>): Job[] {
  return [{ ...job, state: 'running', done: null, endedAt: null, reason: null, read: false }, ...jobs];
}

export function progressJob(jobs: readonly Job[], id: string, done: number): Job[] {
  return jobs.map((j) => (j.id === id && j.state === 'running' ? { ...j, done: Math.min(1, Math.max(0, done)) } : j));
}

/** A job finished or failed, oldest finished entries dropped past `KEEP_FINISHED`. */
export function endJob(jobs: readonly Job[], id: string, outcome: { failed: string } | null, now: number): Job[] {
  const ended = jobs.map((j) =>
    j.id === id && j.state === 'running'
      ? { ...j, state: outcome ? ('failed' as const) : ('done' as const), done: outcome ? j.done : 1, endedAt: now, reason: outcome?.failed ?? null }
      : j,
  );
  let finished = 0;
  return ended.filter((j) => j.state === 'running' || ++finished <= KEEP_FINISHED);
}

/** A job taken off the list: stopped by the person, so there's nothing to report. */
export function dropJob(jobs: readonly Job[], id: string): Job[] {
  return jobs.filter((j) => j.id !== id);
}

export function markAllRead(jobs: readonly Job[]): Job[] {
  return jobs.some((j) => j.state !== 'running' && !j.read) ? jobs.map((j) => (j.state !== 'running' && !j.read ? { ...j, read: true } : j)) : (jobs as Job[]);
}

export function markRead(jobs: readonly Job[], id: string): Job[] {
  return jobs.map((j) => (j.id === id && !j.read ? { ...j, read: true } : j));
}

/** Everything that finished or failed taken off the list; what's running stays. */
export function clearFinished(jobs: readonly Job[]): Job[] {
  return jobs.filter((j) => j.state === 'running');
}

export function runningJobs(jobs: readonly Job[]): Job[] {
  return jobs.filter((j) => j.state === 'running');
}

/** Finished or failed entries not yet seen. */
export function unreadCount(jobs: readonly Job[]): number {
  return jobs.filter((j) => j.state !== 'running' && !j.read).length;
}

/** The job running on a take, if there is one: what its row and its buttons go by. */
export function runningOnTake(jobs: readonly Job[], songId: string, takeId: string, kinds?: readonly JobKind[]): Job | null {
  return jobs.find((j) => j.state === 'running' && j.songId === songId && j.takeId === takeId && (!kinds || kinds.includes(j.kind))) ?? null;
}

/** How long ago a job ended, for the Activity screen: "Just now", "12 minutes ago", "3 hours ago", "2 days ago". */
export function agoText(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}
