/**
 * Background work the person started and may have left the screen of: making a synth, tuned or
 * cleaned version of a take, a harmony, a pad, writing down the words. Pure bookkeeping (src/state/jobs.ts holds
 * the list and runs the work): what is running, how far along, and what finished or failed, for the
 * bar under the screens, the take's own row and the Activity screen.
 */

export type JobKind = 'synth' | 'pad' | 'tune' | 'harmony' | 'suggestComp' | 'clean' | 'louder' | 'reverse' | 'fit' | 'writeDown' | 'shareMix' | 'shareClip' | 'shareTracks' | 'merge' | 'mixCheck' | 'cleanTrack' | 'tuneTrack' | 'drums' | 'notes' | 'findNotes' | 'songOut' | 'clickOut' | 'room' | 'stretch';

export interface Job {
  id: string;
  kind: JobKind;
  songId: string;
  songTitle: string;
  /** The take the work is on; null for work on a track or the whole song. */
  takeId: string | null;
  /** What it's on, for the line under the title: a take's or a track's name, or empty for the whole song. */
  target: string;
  /** The tab of the song that shows it. */
  tab: 'takes' | 'layers';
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
  harmony: 'Making the harmony',
  suggestComp: 'Listening to the takes',
  clean: 'Making the cleaned version',
  louder: 'Making the louder version',
  reverse: 'Making the reversed version',
  fit: 'Making the fitted version',
  writeDown: 'Writing down the words',
  shareMix: 'Making the mix',
  shareClip: 'Making the section clip',
  shareTracks: 'Making the track files',
  merge: 'Merging the tracks',
  mixCheck: 'Checking the mix',
  cleanTrack: 'Cleaning the track',
  tuneTrack: 'Tuning the track',
  drums: 'Making the drums',
  notes: 'Making the sound of the notes',
  findNotes: 'Finding the notes',
  songOut: 'Taking the song out',
  clickOut: 'Taking the click out',
  room: 'Recording the room',
  stretch: 'Stretching the clip',
};

const READY: Record<JobKind, string> = {
  synth: 'Synth version is ready',
  pad: 'Pad is ready',
  tune: 'Tuned version is ready',
  harmony: 'Harmony is ready',
  suggestComp: 'Comp is suggested',
  clean: 'Cleaned version is ready',
  louder: 'Louder version is ready',
  reverse: 'Reversed version is ready',
  fit: 'Fitted version is ready',
  writeDown: 'Words are written down',
  shareMix: 'Mix is ready',
  shareClip: 'Section clip is ready',
  shareTracks: 'Track files are ready',
  merge: 'Tracks are merged',
  mixCheck: 'Mix check is done',
  cleanTrack: 'Track is cleaned',
  tuneTrack: 'Track is tuned',
  drums: 'Drums are ready',
  notes: 'Sound of the notes is ready',
  findNotes: 'Notes are found',
  songOut: 'Song is taken out',
  clickOut: 'Click is taken out',
  room: 'Room is recorded',
  stretch: 'Clip is stretched',
};

const COULDNT: Record<JobKind, string> = {
  synth: "Couldn't make the synth version",
  pad: "Couldn't make the pad",
  tune: "Couldn't make the tuned version",
  harmony: "Couldn't make the harmony",
  suggestComp: "Couldn't suggest a comp",
  clean: "Couldn't make the cleaned version",
  louder: "Couldn't make the louder version",
  reverse: "Couldn't make the reversed version",
  fit: "Couldn't make the fitted version",
  writeDown: "Couldn't write down the words",
  shareMix: "Couldn't make the mix",
  shareClip: "Couldn't make the section clip",
  shareTracks: "Couldn't make the track files",
  merge: "Couldn't merge the tracks",
  mixCheck: "Couldn't check the mix",
  cleanTrack: "Couldn't clean the track",
  tuneTrack: "Couldn't tune the track",
  drums: "Couldn't make the drums",
  notes: "Couldn't make the sound of the notes",
  findNotes: "Couldn't find the notes",
  songOut: "Couldn't take the song out",
  clickOut: "Couldn't take the click out",
  room: "Couldn't record the room",
  stretch: "Couldn't stretch the clip",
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

/** Whether a job is one the app starts itself when a track's settings change, or a clip's edge is let go of: it leaves no entry when it works. */
export function isAutomatic(kind: JobKind): boolean {
  return kind === 'cleanTrack' || kind === 'tuneTrack' || kind === 'drums' || kind === 'notes' || kind === 'stretch';
}

/** What the toast over the screens shows: running work the person started. A pass the app starts itself (`isAutomatic`) shows on its own track or clip instead. */
export function toastJobs(jobs: readonly Job[]): Job[] {
  return jobs.filter((j) => j.state === 'running' && !isAutomatic(j.kind));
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

const KINDS: readonly JobKind[] = ['synth', 'pad', 'tune', 'harmony', 'suggestComp', 'clean', 'louder', 'reverse', 'fit', 'writeDown', 'shareMix', 'shareClip', 'shareTracks', 'merge', 'mixCheck', 'cleanTrack', 'tuneTrack', 'drums', 'notes', 'findNotes', 'songOut', 'clickOut', 'room', 'stretch'];

/** What is kept on the phone: only what finished or failed. Work that was running when the app closed is gone. */
export function serializeJobs(jobs: readonly Job[]): string {
  return JSON.stringify(jobs.filter((j) => j.state !== 'running'));
}

/** The entries read back from `serializeJobs`; anything unreadable is left out, and an unreadable file is an empty list. */
export function parseJobs(text: string | null): Job[] {
  if (!text) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const jobs: Job[] = [];
  for (const j of raw) {
    if (!j || typeof j !== 'object') continue;
    const o = j as Record<string, unknown>;
    if (typeof o.id !== 'string' || !KINDS.includes(o.kind as JobKind) || typeof o.songId !== 'string' || typeof o.songTitle !== 'string') continue;
    if (o.state !== 'done' && o.state !== 'failed') continue;
    if (typeof o.startedAt !== 'number' || typeof o.endedAt !== 'number') continue;
    jobs.push({
      id: o.id,
      kind: o.kind as JobKind,
      songId: o.songId,
      songTitle: o.songTitle,
      takeId: typeof o.takeId === 'string' ? o.takeId : null,
      target: typeof o.target === 'string' ? o.target : '',
      tab: o.tab === 'layers' ? 'layers' : 'takes',
      state: o.state,
      done: o.state === 'done' ? 1 : typeof o.done === 'number' ? o.done : null,
      stoppable: false,
      startedAt: o.startedAt,
      endedAt: o.endedAt,
      reason: typeof o.reason === 'string' ? o.reason : null,
      read: o.read === true,
    });
  }
  return jobs;
}

/** The entries read back from the phone joined to those made since the app opened, newest first, keeping `KEEP_FINISHED`. */
export function restoreJobs(current: readonly Job[], saved: readonly Job[]): Job[] {
  const have = new Set(current.map((j) => j.id));
  const all = [...current, ...saved.filter((j) => !have.has(j.id))];
  const running = all.filter((j) => j.state === 'running');
  const finished = all
    .filter((j) => j.state !== 'running')
    .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
    .slice(0, KEEP_FINISHED);
  return [...running, ...finished];
}
