import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { jobTitle, runningJobs, type Job } from '../core/jobs';
import { useJobs } from '../state/jobs';
import { tap } from './kit';
import { radius, size, space, tabular, useColors, weight } from './theme';

/** Opens the song a job was for, on the tab that shows it (with the take's row open for a take). */
export function openJobTake(router: ReturnType<typeof useRouter>, job: Job): void {
  router.push({ pathname: '/song/[id]', params: job.takeId ? { id: job.songId, tab: job.tab, take: job.takeId } : { id: job.songId, tab: job.tab } });
}

/**
 * Background work (src/core/jobs.ts) still running, in the bar's place under every screen, the way
 * the Now Playing bar shows a song: what's being made, which song it's for, and how far along it is.
 * Tapping it opens the take. With several running it shows the newest, and Activity lists the rest.
 */
export function ActivityBar() {
  const c = useColors();
  const router = useRouter();
  const running = runningJobs(useJobs());
  const job = running[0];
  if (!job) return null;
  const done = job.done;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${jobTitle(job)}, ${job.songTitle}`}
      accessibilityHint="Opens the take"
      onPress={() => {
        tap();
        openJobTake(router, job);
      }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm + 2, paddingHorizontal: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden', opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ flex: 1, gap: 1 }}>
        <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>
          {jobTitle(job)}
        </Text>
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
  );
}
