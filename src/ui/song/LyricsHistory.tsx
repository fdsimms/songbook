import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { dayKeyOf, longDay } from '../../core/dates';
import { failureText } from '../../core/failure';
import { lineChanges, restoreLyrics, versionDay, type LyricsVersion } from '../../core/lyricsHistory';
import type { Song } from '../../core/types';
import { useApp } from '../../state/AppState';
import type { Change } from '../../state/useSong';
import { LyricsFont } from '../AppFont';
import { Body, Button, Card, Label } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { ChordSheet } from './ChordSheet';

/** "1 line" or "3 lines". */
function lines(n: number): string {
  return `${n} ${n === 1 ? 'line' : 'lines'}`;
}

/** What restoring a copy would do, in words. */
function summary(version: LyricsVersion, current: string): string {
  const { removed, added } = lineChanges(version, current);
  if (removed === 0 && added === 0) return 'Same lines as now.';
  return [removed > 0 ? `Takes out ${lines(removed)}` : null, added > 0 ? `${removed > 0 ? 'brings back' : 'Brings back'} ${lines(added)}` : null].filter(Boolean).join(' and ') + '.';
}

/**
 * A "History" row at the bottom of the Lyrics pane, shown once there is an earlier copy, that opens the song's earlier lyrics
 * (src/core/lyricsHistory.ts): one copy a day at most, newest first, each with when those lyrics were
 * last changed and what restoring it would do. Tapping a copy reads it in full; Restore puts it in the
 * lyrics as an ordinary edit (Undo takes it back), after keeping the lyrics it replaces as a copy.
 */
export function LyricsHistory({ song, change, saves }: { song: Song; change: Change; saves: number }) {
  const c = useColors();
  const { storage } = useApp();
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<LyricsVersion[] | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!storage) return;
    let current = true;
    storage.library
      .lyricsVersions(song.id)
      .then((v) => current && setVersions(v))
      .catch(() => current && setVersions([]));
    return () => {
      current = false;
    };
  }, [storage, song.id, saves]);

  async function restore(version: LyricsVersion) {
    if (!storage || busy) return;
    setBusy(true);
    setNote(null);
    try {
      // The lyrics being replaced are kept first, so nothing is lost even after the app closes.
      setVersions(await storage.library.keepBeforeRestore(song));
      change((s) => restoreLyrics(s, version, new Date()), { now: true });
      setNote('Restored. Undo puts the lyrics back.');
      setReading(null);
    } catch (e) {
      setNote(failureText("Couldn't keep the current lyrics, so nothing was restored.", e));
    } finally {
      setBusy(false);
    }
  }

  // A copy identical to the current lyrics has nothing to read or restore, so it isn't listed.
  const earlier = versions?.filter((v) => v.lyrics !== song.lyrics) ?? null;

  // Nothing to show until there is a copy to read: the row appears with the first one, after the save that keeps it.
  if (storage && (earlier === null || earlier.length === 0)) return null;

  return (
    <View style={{ gap: space.sm }}>
      <Button title="History" icon="clock.arrow.circlepath" kind="ghost" onPress={() => setOpen(!open)} accessibilityLabel={open ? 'Hide earlier lyrics' : 'Show earlier lyrics'} />
      {open ? (
        <Card style={{ padding: space.md, gap: space.sm }}>
          <Label>Earlier lyrics</Label>
          {note ? <Body soft>{note}</Body> : null}
          {earlier === null ? (
            <Body soft>Looking for earlier lyrics.</Body>
          ) : (
            earlier.map((v) => {
              const day = longDay(dayKeyOf(new Date(v.asOf))) ?? longDay(versionDay(v)) ?? v.id;
              const on = reading === v.id;
              return (
                <View key={v.id} style={{ gap: space.sm, paddingVertical: space.xs }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`Read the lyrics as of ${day}`} onPress={() => setReading(on ? null : v.id)} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.6 : 1 })}>
                      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>As of {day}</Text>
                      <Text style={{ color: c.inkSoft, fontSize: size.small }}>{summary(v, song.lyrics)}</Text>
                    </Pressable>
                    <Button title="Restore" small disabled={busy} onPress={() => void restore(v)} accessibilityLabel={`Restore the lyrics as of ${day}`} />
                  </View>
                  {on ? (
                    <View style={{ padding: space.md, borderRadius: radius.sm, backgroundColor: c.fill }}>
                      <ChordSheet lyrics={v.lyrics} />
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
          {storage ? null : <LyricsFont><Body soft>Earlier lyrics aren't available here.</Body></LyricsFont>}
        </Card>
      ) : null}
    </View>
  );
}
