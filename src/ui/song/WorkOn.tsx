import React, { useState } from 'react';
import { COLUMN } from '../../core/layout';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { relativeDay } from '../../core/dates';
import type { Song, WorkItem } from '../../core/types';
import { addWorkItem, fixedWorkItems, openWorkItems, removeWorkItem, setWorkItemFixed } from '../../core/workOn';
import type { Change } from '../../state/useSong';
import { Button, Card, Field, IconButton, Label } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { dim, size, space, useColors, useContentMax } from '../theme';
import { SheetModal } from '../SheetModal';

/**
 * The song's "To work on" list (src/core/workOn.ts). `WorkOnList` is the whole of it, for adding,
 * checking off and taking out: in Lyrics, and in the performance view's sheet (`WorkOnSheet`).
 * `WorkOnCard` is only what's still open, for the top of the performance view, and is nothing when
 * nothing is.
 */

function Item({ item, song, change, removable }: { item: WorkItem; song: Song; change: Change; removable?: boolean }) {
  const c = useColors();
  const fixed = !!item.fixedAt;
  const when = fixed ? relativeDay(item.fixedAt, new Date()) : relativeDay(item.addedAt, new Date());
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.xs, opacity: fixed ? dim.pressed : 1 }}>
      <IconButton
        icon={fixed ? 'checkmark.circle.fill' : 'circle'}
        label={fixed ? `Put "${item.text}" back on the list` : `Mark "${item.text}" as fixed`}
        color={fixed ? c.accent : c.inkFaint}
        onPress={() => change((s) => setWorkItemFixed(s, item.id, !fixed, new Date()), { now: true })}
        fallback={fixed ? '✓' : '○'}
      />
      <View style={{ flex: 1, paddingTop: space.smd, gap: space.xxs }}>
        <Text style={{ color: c.ink, fontSize: size.body }}>{item.text}</Text>
        {when ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{fixed ? `Fixed ${when}` : `Added ${when}`}</Text> : null}
      </View>
      {removable ? (
        <IconButton icon="trash" label={`Remove "${item.text}"`} color={c.danger} diameter={36} onPress={() => change((s) => removeWorkItem(s, item.id, new Date()), { now: true })} fallback="🗑" />
      ) : null}
    </View>
  );
}

/** `heading` false where something above already says "To work on" (the performance view's sheet). */
export function WorkOnList({ song, change, heading = true, autoFocus }: { song: Song; change: Change; heading?: boolean; autoFocus?: boolean }) {
  const [draft, setDraft] = useState('');
  const [showFixed, setShowFixed] = useState(false);
  const open = openWorkItems(song);
  const fixed = fixedWorkItems(song);
  const add = () => {
    if (!draft.trim()) return;
    change((s) => addWorkItem(s, draft, new Date()), { now: true });
    setDraft('');
  };
  return (
    <View style={{ gap: space.sm }}>
      {heading ? <Label>To work on</Label> : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
        <Field
          label="Add something to work on"
          style={{ flex: 1 }}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={add}
          returnKeyType="done"
          autoFocus={autoFocus}
          placeholder="e.g. Rushed the second chorus"
        />
        <Button title="Add" disabled={!draft.trim()} onPress={add} />
      </View>
      {open.map((item) => (
        <Item key={item.id} item={item} song={song} change={change} removable />
      ))}
      {fixed.length > 0 ? (
        <View style={{ flexDirection: 'row' }}>
          <Button
            kind="ghost"
            small
            title={showFixed ? 'Hide fixed' : fixed.length === 1 ? 'Show 1 fixed' : `Show ${fixed.length} fixed`}
            onPress={() => setShowFixed((v) => !v)}
          />
        </View>
      ) : null}
      {showFixed ? fixed.map((item) => <Item key={item.id} item={item} song={song} change={change} removable />) : null}
    </View>
  );
}

export function WorkOnCard({ song, change }: { song: Song; change: Change }) {
  const open = openWorkItems(song);
  if (open.length === 0) return null;
  return (
    <Card style={{ paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.xs, gap: space.xs }}>
      <Label style={{ paddingHorizontal: space.xs }}>To work on</Label>
      {open.map((item) => (
        <Item key={item.id} item={item} song={song} change={change} />
      ))}
    </Card>
  );
}

/** The whole list in a sheet over the performance view, opened from its toolbar to jot something down. */
export function WorkOnSheet({ open, onClose, song, change }: { open: boolean; onClose: () => void; song: Song; change: Change }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const insets = useSafeAreaInsets();
  return (
    <SheetModal visible={open} onClose={onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>To work on</BigTitle>
          </View>
          <HeaderButton icon="checkmark" label="Done" onPress={onClose} fallback="✓" />
        </View>
        <WorkOnList song={song} change={change} heading={false} autoFocus />
      </ScrollView>
    </SheetModal>
  );
}
