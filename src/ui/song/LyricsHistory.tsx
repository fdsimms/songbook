import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { dayDate } from '../../core/dates';
import { lineChanges } from '../../core/lyricsHistory';
import type { Song } from '../../core/types';
import { Body, Button, Field, Label, Waiting } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { ChordSheet } from './ChordSheet';
import { keptDay, type LyricsVersions } from './useLyricsVersions';
import Animated from 'react-native-reanimated';
import { appear } from '../motion';
import { useBusy } from '../useBusy';

/** "1 line" or "3 lines". */
function lines(n: number): string {
  return `${n} ${n === 1 ? 'line' : 'lines'}`;
}

/** What restoring a copy would do, in words. */
function summary(lyrics: string, current: string): string {
  const { removed, added } = lineChanges({ lyrics }, current);
  if (removed === 0 && added === 0) return 'Same lines as now.';
  return [removed > 0 ? `Takes out ${lines(removed)}` : null, added > 0 ? `${removed > 0 ? 'brings back' : 'Brings back'} ${lines(added)}` : null].filter(Boolean).join(' and ') + '.';
}

/**
 * View's History page (LyricsView.tsx), the song's earlier lyrics: saving the lyrics now under a name (src/core/savedLyrics.ts), the versions saved that way, kept until deleted,
 * and the copies kept each day (src/core/lyricsHistory.ts), each newest first with what restoring it
 * would do. Tapping one reads it in full; Compare opens it beside the lyrics now; Restore puts it in the
 * lyrics as an ordinary edit (Undo takes it back), after keeping the lyrics it replaces as a copy.
 */
export function LyricsHistory({ song, versions }: { song: Song; versions: LyricsVersions }) {
  const [reading, setReading] = useState<string | null>(null);
  const [name, setName] = useState('');
  const { saved, note, available } = versions;
  const { busy, run } = useBusy();

  const earlier = earlierOf(song, versions);

  const row = (key: string, title: string, subtitle: string | null, lyrics: string, extra?: React.ReactNode) => (
    <VersionRow
      key={key}
      title={title}
      subtitle={subtitle}
      change={summary(lyrics, song.lyrics)}
      lyrics={lyrics}
      reading={reading === key}
      onRead={() => setReading(reading === key ? null : key)}
      busy={versions.busy}
      restoring={busy.has(key)}
      onCompare={() => versions.compare(key, 'main')}
      onRestore={() => {
        setReading(null);
        void run(key, () => versions.restore(lyrics));
      }}
      extra={extra}
    />
  );

  return (
    <View style={{ gap: space.lg }}>
      {note ? <Body soft>{note}</Body> : null}
      {available && song.lyrics.trim() ? (
        <View style={{ gap: space.sm }}>
          <Field label="Save these lyrics as a version" value={name} onChangeText={setName} placeholder="e.g. Before rewriting verse 2" returnKeyType="done" />
          <Button
            title="Save"
            kind="primary"
            busy={busy.has('save')}
            disabled={versions.busy && !busy.has('save')}
            style={{ alignSelf: 'flex-start' }}
            onPress={() => void run('save', () => versions.saveVersion(name).then((ok) => ok && setName('')))}
          />
        </View>
      ) : null}
      {saved?.length ? (
        <View style={{ gap: space.xs }}>
          <Label>Saved</Label>
          {saved.map((v) =>
            row(`saved:${v.id}`, v.name, savedOn(v.savedAt), v.lyrics, <Button title="Delete" kind="danger" small onPress={() => versions.deleteSaved(v)} accessibilityLabel={`Delete ${v.name}`} />),
          )}
        </View>
      ) : null}
      {earlier?.length ? (
        <View style={{ gap: space.xs }}>
          <Label>Kept each day</Label>
          {earlier.map((v) => row(`kept:${v.id}`, `As of ${keptDay(v)}`, "Before that day's first edit", v.lyrics))}
        </View>
      ) : null}
      {available && earlier === null ? <Waiting text="Looking for earlier lyrics." /> : null}
      {available ? null : <Body soft>Earlier lyrics aren't available here.</Body>}
    </View>
  );
}

/** Whether there's anything on the page: lyrics to save, or a copy to read. */
export function hasHistory(song: Song, versions: LyricsVersions): boolean {
  return !versions.available || !!song.lyrics.trim() || !!earlierOf(song, versions)?.length || !!versions.saved?.length;
}

/** The copies kept each day, without one identical to the lyrics now, which has nothing to read or restore; null until they're read. */
function earlierOf(song: Song, { kept }: LyricsVersions) {
  return kept?.filter((v) => v.lyrics !== song.lyrics) ?? null;
}

function savedOn(iso: string): string | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `Saved ${dayDate(d, new Date())}`;
}

function VersionRow({
  title,
  subtitle,
  change,
  lyrics,
  reading,
  onRead,
  busy,
  restoring,
  onCompare,
  onRestore,
  extra,
}: {
  title: string;
  subtitle: string | null;
  change: string;
  lyrics: string;
  reading: boolean;
  onRead: () => void;
  /** Something is being saved or restored, here or on another row. */
  busy: boolean;
  /** This one is what's being restored. */
  restoring: boolean;
  onCompare: () => void;
  onRestore: () => void;
  /** Under the lyrics while they're being read (a saved version's Delete). */
  extra?: React.ReactNode;
}) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm, paddingVertical: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: reading }} accessibilityLabel={`Read ${title}`} onPress={onRead} style={({ pressed }) => ({ flexGrow: 1, flexBasis: 160, opacity: pressed ? dim.pressed : 1 })}>
          <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{title}</Text>
          {subtitle ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{subtitle}</Text> : null}
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>{change}</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Compare" small onPress={onCompare} accessibilityLabel={`Compare ${title} with the lyrics now`} />
          <Button title="Restore" small busy={restoring} disabled={busy && !restoring} onPress={onRestore} accessibilityLabel={`Restore ${title}`} />
        </View>
      </View>
      {reading ? (
        <Animated.View entering={appear}>
        <View style={{ gap: space.sm }}>
          <View style={{ padding: space.md, borderRadius: radius.sm, backgroundColor: c.fill }}>
            <ChordSheet lyrics={lyrics} />
          </View>
          {extra ? <View style={{ alignSelf: 'flex-start' }}>{extra}</View> : null}
        </View>
        </Animated.View>
      ) : null}
    </View>
  );
}
