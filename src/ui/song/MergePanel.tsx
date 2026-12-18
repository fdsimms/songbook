import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Song } from '../../core/types';
import { mergeTracks } from '../../state/mergeTracks';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, Icon, PanelHeader } from '../kit';
import { useNoteHelp } from '../TermHelp';
import { dim, size, space, useColors } from '../theme';
import { failureText } from '../../core/failure';

/**
 * Merging tracks into one (src/state/mergeTracks.ts): pick which, starting from the track it was
 * opened from.
 */
export function MergePanel({
  song,
  from,
  change,
  storage,
  disabled,
  onDone,
}: {
  song: Song;
  from: string;
  change: Change;
  storage: Storage | null;
  disabled: boolean;
  onDone: () => void;
}) {
  const c = useColors();
  const [picked, setPicked] = useState<string[]>([from]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const chosen = song.tracks.filter((t) => picked.includes(t.id));

  const help = useNoteHelp('Merge tracks', 'Mixes the tracks you pick into one new track, with their volume, left and right, and effects. The tracks you merge are muted, not deleted.');

  async function merge() {
    if (!storage) return;
    setBusy(true);
    setNote(null);
    try {
      const result = await mergeTracks(song, picked, storage, change);
      if (result.ok) onDone();
      else setNote(result.reason);
    } catch (e) {
      setNote(failureText("Couldn't merge the tracks.", e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <PanelHeader kind="Merge tracks" mark={help.button} onClose={onDone} />
      {help.panel}
      <View>
        {/* Not a group, which has no recordings of its own to merge. */}
        {song.tracks.filter((t) => !t.reference && !t.isGroup).map((t) => {
          const on = picked.includes(t.id);
          return (
            <Pressable
              key={t.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => setPicked((p) => (on ? p.filter((id) => id !== t.id) : [...p, t.id]))}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, opacity: pressed ? dim.pressed : 1 })}
            >
              <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkFaint} size={22} fallback={on ? '☑' : '☐'} />
              <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{t.name}</Text>
              {t.clips.length === 0 ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>Empty</Text> : null}
            </Pressable>
          );
        })}
      </View>
      {note ? <Body>{note}</Body> : null}
      <View style={{ flexDirection: 'row' }}>
        <Button
          title={chosen.length < 2 ? 'Pick at least two tracks' : `Merge ${chosen.length} tracks`}
          icon="arrow.triangle.merge"
          kind="primary"
          busy={busy}
          disabled={disabled || chosen.length < 2 || !storage}
          onPress={() => void merge()}
        />
      </View>
    </Card>
  );
}
