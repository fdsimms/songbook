import { describe, expect, it } from 'vitest';
import { KEEP_FINISHED, agoText, clearFinished, dropJob, endJob, jobTitle, markAllRead, markRead, progressJob, runningJobs, runningOnTake, startJob, unreadCount, type Job } from '../../src/core/jobs';

const spec = (id: string, kind: Job['kind'] = 'clean', takeId = 't1') => ({ id, kind, songId: 's1', songTitle: 'Song', takeId, takeName: 'Take', stoppable: true, startedAt: 1000 });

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
});
