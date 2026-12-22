import React, { useState } from 'react';
import { Alert, Platform, Pressable, Text, View } from 'react-native';
import { deleteDraft, draftOf, newDraft, renameDraft } from '../../core/drafts';
import { newId } from '../../core/id';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, Field, Icon } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { dim, radius, size, space, useColors, weight } from '../theme';
import type { LyricsVersions } from './useLyricsVersions';

/**
 * Drafts of the lyrics (src/core/drafts.ts), at the top of the Lyrics pane: a button naming the lyrics
 * shown (the main lyrics or a draft) that opens the list of them, and starting, renaming and deleting
 * one. On a draft, a card says the main lyrics are untouched and offers Compare with main and Use this draft.
 * `song` and `change` are the song's own; the pane shows and edits `draftId`'s view of it. `beside` sits at the
 * other end of the button's row (Edit, Read and Learn, and View), and stays when there's nothing to pick yet.
 */
export function LyricsDrafts({ song, change, draftId, onDraft, versions, beside }: { song: Song; change: Change; draftId: string | null; onDraft: (id: string | null) => void; versions: LyricsVersions; beside?: React.ReactNode }) {
  const c = useColors();
  const draft = draftOf(song, draftId);
  // A new draft's name ('new') or the open draft's new name ('rename'), while it's being typed.
  const [naming, setNaming] = useState<{ kind: 'new' | 'rename'; name: string } | null>(null);
  const drafts = song.drafts ?? [];
  const row = (picker: React.ReactNode) => (
    // The picker keeps its name whole; in a narrow column `beside` goes under it as one piece.
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm, rowGap: space.sm }}>
      <View style={{ marginRight: 'auto' }}>{picker}</View>
      {beside ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, maxWidth: '100%' }}>{beside}</View> : null}
    </View>
  );
  if (!song.lyrics.trim() && drafts.length === 0) return beside ? row(null) : null;

  function confirmDelete() {
    if (!draft) return;
    const remove = () => {
      onDraft(null);
      change((s) => deleteDraft(s, draft.id, new Date()), { now: true });
    };
    if (Platform.OS === 'web') return remove();
    Alert.alert(`Delete "${draft.name}"?`, 'The main lyrics stay as they are. Undo brings the draft back.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);
  }

  function saveName() {
    if (!naming) return;
    const now = new Date();
    if (naming.kind === 'new') {
      const id = newId(now);
      change((s) => newDraft(s, naming.name, now, id).song, { now: true });
      onDraft(id);
    } else if (draft) {
      change((s) => renameDraft(s, draft.id, naming.name, now), { now: true });
    }
    setNaming(null);
  }

  const name = draft?.name ?? 'Main lyrics';
  return (
    <View style={{ gap: space.sm }}>
      {row(<MoreMenu
        label={`Showing ${name}`}
        title="Drafts"
        message="The main lyrics are the ones Perform, printing and Learn use."
        items={[
          { title: 'Main lyrics', checked: !draft, onPress: () => onDraft(null) },
          ...drafts.map((d) => ({ title: d.name, checked: d.id === draft?.id, onPress: () => onDraft(d.id) })),
          { title: draft ? 'New draft from this draft' : 'New draft from these lyrics', icon: 'plus' as const, group: true, onPress: () => setNaming({ kind: 'new', name: '' }) },
          ...(draft
            ? [
                { title: 'Rename this draft', icon: 'pencil' as const, onPress: () => setNaming({ kind: 'rename', name: draft.name }) },
                { title: 'Delete this draft', icon: 'trash' as const, onPress: confirmDelete, destructive: true },
              ]
            : []),
        ]}
        trigger={(show) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Showing ${name}`}
            accessibilityHint="Opens the drafts of these lyrics"
            onPress={show}
            // Plain text on the main lyrics, as a menu's title reads; washed in the accent on a draft, so it's plain which is showing.
            style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 36, paddingHorizontal: draft ? space.md : 0, borderRadius: radius.pill, backgroundColor: draft ? c.accentSoft : 'transparent', opacity: pressed ? dim.pressed : 1 })}
          >
            <Text numberOfLines={1} style={{ flexShrink: 1, color: draft ? c.accent : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
              {name}
            </Text>
            <Icon name="chevron.down" color={draft ? c.accent : c.inkFaint} size={12} fallback="⌄" />
          </Pressable>
        )}
      />)}
      {naming ? (
        <View style={{ gap: space.sm }}>
          <Field
            label={naming.kind === 'new' ? 'Name of the new draft' : 'Name'}
            optional={naming.kind === 'new'}
            value={naming.name}
            onChangeText={(text) => setNaming({ ...naming, name: text })}
            placeholder="e.g. Darker second verse"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={saveName}
          />
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button title={naming.kind === 'new' ? 'Start draft' : 'Save'} kind="primary" disabled={naming.kind === 'rename' && !naming.name.trim()} onPress={saveName} />
            <Button title="Cancel" kind="ghost" onPress={() => setNaming(null)} />
          </View>
        </View>
      ) : null}
      {draft ? (
        <Card style={{ padding: space.md, gap: space.sm }}>
          <Body>This is a draft. The main lyrics stay as they were until you use this one.</Body>
          {versions.note ? <Body soft>{versions.note}</Body> : null}
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button title="Compare with main" small onPress={() => versions.compare('main', `draft:${draft.id}`)} />
            <Button title="Use this draft" small kind="primary" disabled={versions.busy || !versions.available} onPress={() => void versions.adopt(draft.id)} />
          </View>
        </Card>
      ) : null}
    </View>
  );
}
