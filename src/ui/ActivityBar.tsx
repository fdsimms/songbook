import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { jobTitle, runningJobs, type Job } from '../core/jobs';
import { useJobs } from '../state/jobs';
import { tap } from './kit';
import { radius, size, space, tabular, useColors, useContentMax, weight } from './theme';
import { COLUMN } from '../core/layout';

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
  const running = runningJobs(useJobs());
  const job = running[0];
  if (!job) return null;
  const done = job.done;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: left + space.lg, right: space.lg, bottom, alignItems: 'center' }}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={job.target ? `${jobTitle(job)}, ${job.target}, ${job.songTitle}` : `${jobTitle(job)}, ${job.songTitle}`}
      accessibilityHint="Opens the take"
      onPress={() => {
        tap();
        openJobTake(router, job);
      }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm + 2, paddingHorizontal: space.md, maxWidth: width, width: '100%', borderRadius: radius.lg, backgroundColor: c.raised, overflow: 'hidden', opacity: pressed ? 0.7 : 1, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } })}
    >
      <View style={{ flex: 1, gap: 1 }}>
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
      {done !== null ? <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold, ...tabular }}>{Math.round(done * 100)}%</Text> : null}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: c.fill }}>
        {done !== null ? <View style={{ width: `${done * 100}%`, height: 3, backgroundColor: c.accent }} /> : null}
      </View>
    </Pressable>
    </View>
  );
}
