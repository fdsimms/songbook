import { useRouter } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { jobTitle, toastJobs, type Job } from '../core/jobs';
import { useJobs } from '../state/jobs';
import { size, space, tabular, useColors, useContentMax, weight } from './theme';
import { COLUMN } from '../core/layout';
import { Toast } from './Toast';

/** Opens the song a job was for, on the tab that shows it (with the take's row open for a take). */
export function openJobTake(router: ReturnType<typeof useRouter>, job: Job): void {
  router.push({ pathname: '/song/[id]', params: job.takeId ? { id: job.songId, tab: job.tab, take: job.takeId } : { id: job.songId, tab: job.tab } });
}

/**
 * Background work (src/core/jobs.ts) still running, as a toast floating over the bottom of every screen
 * (it takes no room from the screen, unlike the Now Playing bar): what's being made, which song it's for,
 * and how far along it is. Tapping it opens the take. With several running it shows the newest, and
 * Activity lists the rest. `bottom` is how far above the screen's bottom it sits, which clears the bars
 * and the song screen's transport.
 */
export function ActivityToast({ bottom, left }: { bottom: number; left: number }) {
  const c = useColors();
  const router = useRouter();
  const width = useContentMax(COLUMN.list);
  const running = toastJobs(useJobs());
  const job = running[0];
  if (!job) return null;
  const done = job.done;
  return (
    <Toast
      bottom={bottom}
      left={left}
      maxWidth={width}
      accessibilityLabel={job.target ? `${jobTitle(job)}, ${job.target}, ${job.songTitle}` : `${jobTitle(job)}, ${job.songTitle}`}
      accessibilityHint="Opens the take"
      onPress={() => {
        openJobTake(router, job);
      }}
    >
      <View style={{ flex: 1, gap: 1, paddingVertical: space.xs }}>
        <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>
          {jobTitle(job)}
        </Text>
        {job.target ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
            {job.target}
          </Text>
        ) : null}
        <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
          {job.songTitle}
        </Text>
        {running.length > 1 ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
            {running.length - 1 === 1 ? '1 more running' : `${running.length - 1} more running`}
          </Text>
        ) : null}
      </View>
      {done !== null ? <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold, paddingRight: space.sm, ...tabular }}>{Math.round(done * 100)}%</Text> : null}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: c.fill }}>
        {done !== null ? <View style={{ width: `${done * 100}%`, height: 3, backgroundColor: c.accent }} /> : null}
      </View>
    </Toast>
  );
}
