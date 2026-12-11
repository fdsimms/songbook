import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { InboxItem } from '../core/inbox';
import { useInbox } from '../state/useInbox';
import { Body, Button, Card, Divider, Label } from './kit';
import { size, space, useColors, weight } from './theme';

function when(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/**
 * Recordings shared from Voice Memos or Files, on the song list until each is put in a song or
 * deleted. Nothing shows when there are none.
 */
export function InboxCard() {
  const c = useColors();
  const router = useRouter();
  const { items, toNewSong, discard } = useInbox();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (items.length === 0) return null;

  async function run(item: InboxItem, what: () => Promise<void>) {
    setBusy(item.id);
    setError(null);
    try {
      await what();
    } catch (e) {
      setError(`Couldn't do that with ${item.name}. ${e instanceof Error ? e.message : ''}`.trim());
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
              {when(item.sharedAt) ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>Shared {when(item.sharedAt)}</Text> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <Button
                  title="Start a song"
                  icon="plus"
                  kind="primary"
                  busy={busy === item.id}
                  onPress={() =>
                    void run(item, async () => {
                      const id = await toNewSong(item);
                      router.push({ pathname: '/song/[id]', params: { id, tab: 'takes' } });
                    })
                  }
                />
                <Button title="Add to a song" disabled={busy === item.id} onPress={() => router.push({ pathname: '/import', params: { id: item.id } })} />
                <Button title="Delete" kind="danger" disabled={busy === item.id} onPress={() => void run(item, () => discard(item))} />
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
