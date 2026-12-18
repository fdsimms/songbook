import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { COLUMN } from '../../core/layout';
import { agoText, jobTitle, type Job } from '../../core/jobs';
import { clearJobs, readAllJobs, readJob, stopJob, useJobs } from '../../state/jobs';
import { openJobTake } from '../ActivityBar';
import { Body, Button, Card, Empty, Label, pressedRow, usePageEnd } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { dim, radius, size, space, tabular, useColors, useContentMax, weight } from '../theme';

/**
 * Background work (src/core/jobs.ts): what is running now, with how far along it is and Stop, and what
 * finished or failed since the app opened. Tapping an entry opens the take. Everything shown counts as
 * seen once the screen is left, which clears the count on the song list's bell.
 */
export function Activity() {
  const pageEnd = usePageEnd();
  const c = useColors();
  const router = useRouter();
  const contentWidth = useContentMax(COLUMN.form);
  const jobs = useJobs();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => () => readAllJobs(), []);

  const running = jobs.filter((j) => j.state === 'running');
  const finished = jobs.filter((j) => j.state !== 'running');

  const open = (job: Job) => {
    readJob(job.id);
    openJobTake(router, job);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Activity" column={COLUMN.form} actions={finished.length > 0 ? <Button title="Clear" kind="ghost" onPress={clearJobs} /> : undefined} />
      {jobs.length === 0 ? (
        <Empty icon="bell" fallback="🔔" title="Nothing yet" body="Making a synth, tuned or cleaned version of a take, a pad, or writing down the words shows up here, with how far along it is." />
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: pageEnd, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
          {running.length > 0 ? (
            <View style={{ gap: space.sm }}>
              <Label style={{ paddingHorizontal: space.lg, fontSize: size.tiny }}>Now</Label>
              {running.map((job) => (
                <Card key={job.id}>
                  <View style={{ padding: space.lg, gap: space.sm }}>
                    <Pressable accessibilityRole="button" accessibilityHint="Opens the take" onPress={() => open(job)} style={({ pressed }) => ({ gap: space.xxs, opacity: pressed ? dim.pressed : 1 })}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                        <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>{jobTitle(job)}</Text>
                        {job.done !== null ? <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold, ...tabular }}>{Math.round(job.done * 100)}%</Text> : null}
                      </View>
                      {job.target ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{job.target}</Text> : null}
                      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{job.songTitle}</Text>
                    </Pressable>
                    <View style={{ height: 4, borderRadius: radius.pill, backgroundColor: c.fill }}>
                      {job.done !== null ? <View style={{ width: `${job.done * 100}%`, height: 4, borderRadius: radius.pill, backgroundColor: c.accent }} /> : null}
                    </View>
                    {job.stoppable ? <Button title="Stop" kind="ghost" onPress={() => stopJob(job.id)} /> : null}
                  </View>
                </Card>
              ))}
            </View>
          ) : null}
          {finished.length > 0 ? (
            <View style={{ gap: space.sm }}>
              <Label style={{ paddingHorizontal: space.lg, fontSize: size.tiny }}>Earlier</Label>
              <Card>
                {finished.map((job, i) => (
                  <Pressable
                    key={job.id}
                    accessibilityRole="button"
                    accessibilityHint="Opens the take"
                    onPress={() => {
                      open(job);
                    }}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border, backgroundColor: pressedRow(c, pressed) })}
                  >
                    <View style={{ width: 8, height: 8, borderRadius: radius.pill, marginTop: space.xsm, backgroundColor: job.read ? 'transparent' : c.record }} />
                    <View style={{ flex: 1, gap: space.xxs }}>
                      <Text style={{ color: job.state === 'failed' ? c.danger : c.ink, fontSize: size.body, fontWeight: weight.bold }}>{jobTitle(job)}</Text>
                      {job.reason ? <Body soft>{job.reason}</Body> : null}
                      {job.target ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{job.target}</Text> : null}
                      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{job.songTitle}</Text>
                      <Text style={{ color: c.inkFaint, fontSize: size.small }}>{agoText(job.endedAt ?? job.startedAt, now)}</Text>
                    </View>
                  </Pressable>
                ))}
              </Card>
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
