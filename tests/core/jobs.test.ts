import { describe, expect, it } from 'vitest';
import { KEEP_FINISHED, agoText, isAutomatic, parseJobs, restoreJobs, serializeJobs, clearFinished, dropJob, endJob, jobTitle, markAllRead, markRead, progressJob, runningJobs, runningOnTake, startJob, toastJobs, unreadCount, type Job } from '../../src/core/jobs';

const spec = (id: string, kind: Job['kind'] = 'clean', takeId: string | null = 't1') => ({ id, kind, songId: 's1', songTitle: 'Song', takeId, target: 'Take', tab: 'takes' as const, stoppable: true, startedAt: 1000 });

describe('jobs', () => {
  it('starts running, newest first, with no progress known', () => {
    const jobs = startJob(startJob([], spec('a')), spec('b'));
    expect(jobs.map((j) => j.id)).toEqual(['b', 'a']);
    expect(jobs[0]).toMatchObject({ state: 'running', done: null, read: false });
  });

  it('keeps progress between 0 and 1 and ignores a job that has ended', () => {
    let jobs = startJob([], spec('a'));
    expect(progressJob(jobs, 'a', 1.4)[0].done).toBe(1);
    expect(progressJob(jobs, 'a', -1)[0].done).toBe(0);
    jobs = endJob(progressJob(jobs, 'a', 0.5), 'a', null, 2000);
    expect(progressJob(jobs, 'a', 0.2)[0].done).toBe(1);
  });

  it('finishes with the reason a failure gave, and says so in its title', () => {
    const jobs = endJob(startJob(startJob([], spec('a')), spec('b', 'tune')), 'a', { failed: 'No notes.' }, 2000);
    const a = jobs.find((j) => j.id === 'a')!;
    expect(a).toMatchObject({ state: 'failed', reason: 'No notes.', endedAt: 2000 });
    expect(jobTitle(a)).toBe("Couldn't make the cleaned version");
    expect(jobTitle(jobs.find((j) => j.id === 'b')!)).toBe('Making the tuned version');
    expect(jobTitle(endJob(jobs, 'b', null, 3000).find((j) => j.id === 'b')!)).toBe('Tuned version is ready');
  });

  it('counts unread entries only once they have finished, and marks them read', () => {
    let jobs = startJob(startJob([], spec('a')), spec('b'));
    expect(unreadCount(jobs)).toBe(0);
    jobs = endJob(endJob(jobs, 'a', null, 2000), 'b', { failed: 'x' }, 2000);
    expect(unreadCount(jobs)).toBe(2);
    expect(unreadCount(markRead(jobs, 'a'))).toBe(1);
    expect(unreadCount(markAllRead(jobs))).toBe(0);
  });

  it('marking all read leaves a running job alone and returns the same list when nothing changes', () => {
    const jobs = startJob([], spec('a'));
    expect(markAllRead(jobs)).toBe(jobs);
  });

  it('drops a stopped job without a trace and clears only what has finished', () => {
    let jobs = startJob(startJob(startJob([], spec('a')), spec('b')), spec('c'));
    jobs = endJob(jobs, 'a', null, 2000);
    expect(dropJob(jobs, 'b').map((j) => j.id)).toEqual(['c', 'a']);
    expect(clearFinished(jobs).map((j) => j.id)).toEqual(['c', 'b']);
    expect(runningJobs(jobs).map((j) => j.id)).toEqual(['c', 'b']);
  });

  it('keeps the newest finished entries and every running one', () => {
    let jobs: Job[] = startJob([], spec('running'));
    for (let i = 0; i < KEEP_FINISHED + 5; i++) {
      jobs = startJob(jobs, spec(`j${i}`));
      jobs = endJob(jobs, `j${i}`, null, 2000 + i);
    }
    expect(jobs.filter((j) => j.state === 'done')).toHaveLength(KEEP_FINISHED);
    expect(jobs.some((j) => j.id === 'running')).toBe(true);
    expect(jobs.some((j) => j.id === 'j0')).toBe(false);
    expect(jobs.some((j) => j.id === `j${KEEP_FINISHED + 4}`)).toBe(true);
  });

  it('finds the job running on a take, by kind when asked', () => {
    const jobs = startJob(startJob([], spec('a', 'writeDown', 't1')), spec('b', 'clean', 't2'));
    expect(runningOnTake(jobs, 's1', 't1')?.id).toBe('a');
    expect(runningOnTake(jobs, 's1', 't1', ['clean', 'tune'])).toBeNull();
    expect(runningOnTake(jobs, 's1', 't2', ['clean', 'tune'])?.id).toBe('b');
    expect(runningOnTake(jobs, 's2', 't2')).toBeNull();
  });

  it('names work on a track or the whole song, which no take row shows', () => {
    const jobs = startJob([], spec('a', 'merge', null));
    expect(runningOnTake(jobs, 's1', 't1')).toBeNull();
    expect(jobTitle(jobs[0])).toBe('Merging the tracks');
    expect(jobTitle(endJob(jobs, 'a', { failed: 'x' }, 2000)[0])).toBe("Couldn't merge the tracks");
  });

  it('treats only the passes the app starts itself as automatic', () => {
    expect(['cleanTrack', 'tuneTrack', 'drums'].every((k) => isAutomatic(k as Job['kind']))).toBe(true);
    expect(['clean', 'merge', 'mixCheck', 'shareMix'].some((k) => isAutomatic(k as Job['kind']))).toBe(false);
  });

  it('keeps the passes the app starts itself out of the toast, but not out of the running list', () => {
    const base = { songId: 's', songTitle: 'Song', takeId: null, target: 'Drums', tab: 'layers' as const, stoppable: false, startedAt: 1 };
    let jobs = startJob([], { ...base, id: 'a', kind: 'drums' });
    jobs = startJob(jobs, { ...base, id: 'b', kind: 'merge' });
    expect(runningJobs(jobs).map((j) => j.id)).toEqual(['b', 'a']);
    expect(toastJobs(jobs).map((j) => j.id)).toEqual(['b']);
  });

  it('says how long ago in plain words', () => {
    const t = 10_000_000;
    expect(agoText(t, t + 20_000)).toBe('Just now');
    expect(agoText(t, t + 60_000)).toBe('1 minute ago');
    expect(agoText(t, t + 12 * 60_000)).toBe('12 minutes ago');
    expect(agoText(t, t + 60 * 60_000)).toBe('1 hour ago');
    expect(agoText(t, t + 5 * 3_600_000)).toBe('5 hours ago');
    expect(agoText(t, t + 48 * 3_600_000)).toBe('2 days ago');
    expect(agoText(t, t - 5000)).toBe('Just now');
  });

  it('keeps only what finished across a restart, and reads it back', () => {
    let jobs = startJob(startJob([], spec('run')), spec('ok'));
    jobs = endJob(endJob(jobs, 'ok', null, 2000), 'run', { failed: 'Nope.' }, 3000);
    jobs = startJob(jobs, spec('still'));
    const back = parseJobs(serializeJobs(jobs));
    expect(back.map((j) => j.id).sort()).toEqual(['ok', 'run']);
    expect(back.find((j) => j.id === 'run')).toMatchObject({ state: 'failed', reason: 'Nope.', stoppable: false });
  });

  it('reads a missing, broken or oddly shaped file as no entries and skips bad ones', () => {
    expect(parseJobs(null)).toEqual([]);
    expect(parseJobs('{nope')).toEqual([]);
    expect(parseJobs('{"a":1}')).toEqual([]);
    expect(parseJobs(JSON.stringify([null, { id: 'x' }, { id: 'y', kind: 'bogus', songId: 's', songTitle: 't', state: 'done', startedAt: 1, endedAt: 2 }]))).toEqual([]);
  });

  it('joins saved entries to this session\'s, without repeats, newest first', () => {
    const now = endJob(startJob([], spec('b')), 'b', null, 5000);
    const saved = endJob(endJob(startJob(startJob([], spec('a')), spec('b')), 'a', null, 1000), 'b', null, 2000);
    const joined = restoreJobs(now, saved);
    expect(joined.map((j) => j.id)).toEqual(['b', 'a']);
    expect(joined[0].endedAt).toBe(5000);
  });
});

describe('recording a room', () => {
  it('says what it is doing, and how it ended', () => {
    const jobs = startJob([], spec('r', 'room', null));
    expect(jobTitle(jobs[0])).toBe('Recording the room');
    expect(jobTitle(endJob(jobs, 'r', null, 2000)[0])).toBe('Room is recorded');
    expect(jobTitle(endJob(jobs, 'r', { failed: 'x' }, 2000)[0])).toBe("Couldn't record the room");
    expect(parseJobs(serializeJobs(endJob(jobs, 'r', null, 2000)))).toHaveLength(1);
  });
});
