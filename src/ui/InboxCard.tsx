import { useIsFocused, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { shortDateTime } from '../core/dates';
import { failureText } from '../core/failure';
import type { InboxItem } from '../core/inbox';
import { formatTime } from '../core/timeline';
import { useInbox } from '../state/useInbox';
import { Body, Button, Card, Divider, Label } from './kit';
import { size, space, tabular, useColors, weight } from './theme';

/**
 * Recordings shared from Voice Memos or Files, on the song list until each is put in a song or
 * deleted. Nothing shows when there are none.
 */
export function InboxCard({ reloadKey = 0 }: { /** Changes when the song list has put a file in the inbox itself, so it's read again. */ reloadKey?: number }) {
  const c = useColors();
  const router = useRouter();
  const { items, toNewSong, discard, reload } = useInbox();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Read again on coming back to the list: a recording added to a song from the picker is gone by then.
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) void reload();
  }, [focused, reload, reloadKey]);
  if (items.length === 0) return null;

  async function run(item: InboxItem, failed: string, what: () => Promise<void>) {
    setBusy(item.id);
    setError(null);
    try {
      await what();
    } catch (e) {
      setError(failureText(failed, e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ gap: space.sm }}>
      <Label>From other apps</Label>
      <Card>
        {items.map((item, i) => (
          <View key={item.id}>
            {i > 0 ? <Divider inset={space.lg} /> : null}
            <View style={{ padding: space.lg, gap: space.sm }}>
              <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
                {item.name}
              </Text>
              {shortDateTime(item.sharedAt) ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>Shared {shortDateTime(item.sharedAt)}</Text> : null}
              {item.duration ? <Text style={{ color: c.inkFaint, fontSize: size.small, ...tabular }}>Length {formatTime(item.duration)}</Text> : null}
              <Text style={{ color: c.inkFaint, fontSize: size.small }}>{item.format} file</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <Button
                  title="Start a song"
                  icon="plus"
                  kind="primary"
                  busy={busy === item.id}
                  onPress={() =>
                    void run(item, `Couldn't start a song from ${item.name}.`, async () => {
                      const id = await toNewSong(item);
                      router.push({ pathname: '/song/[id]', params: { id, tab: 'takes' } });
                    })
                  }
                />
                <Button title="Add to a song" disabled={busy === item.id} onPress={() => router.push({ pathname: '/import', params: { id: item.id } })} />
                <Button title="Delete" kind="danger" disabled={busy === item.id} onPress={() => void run(item, `Couldn't delete ${item.name}.`, () => discard(item))} />
              </View>
            </View>
          </View>
        ))}
      </Card>
      {error ? <Body style={{ color: c.danger }}>{error}</Body> : null}
      <Body soft>Deleting one here leaves the original in the app it came from.</Body>
    </View>
  );
}
