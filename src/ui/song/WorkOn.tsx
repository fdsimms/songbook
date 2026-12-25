import React, { useState } from 'react';
import { COLUMN } from '../../core/layout';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { relativeDay } from '../../core/dates';
import type { Song, WorkItem } from '../../core/types';
import { addWorkItem, fixedWorkItems, openWorkItems, removeWorkItem, setWorkItemFixed } from '../../core/workOn';
import type { Change } from '../../state/useSong';
import { Button, Field, IconButton } from '../kit';
import { QuietField } from './QuietBlock';
import { dim, size, space, useColors, useContentMax } from '../theme';
import { SheetModal } from '../SheetModal';
import { SheetHeader } from '../SheetHeader';

/**
 * The song's "To work on" list (src/core/workOn.ts), for adding, checking off and taking out: a block under the
 * lyrics (`WorkOnBlock`), and the performance view's sheet (`WorkOnSheet`), whose button says how many are
 * left (PerformBar.tsx).
 */

function Item({ item, change }: { item: WorkItem; change: Change }) {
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
      <IconButton icon="trash" label={`Remove "${item.text}"`} color={c.danger} diameter={36} onPress={() => change((s) => removeWorkItem(s, item.id, new Date()), { now: true })} fallback="🗑" />
    </View>
  );
}

/** What's being typed to add to the list, and adding it. */
function useAdding(change: Change) {
  const [draft, setDraft] = useState('');
  const add = () => {
    if (!draft.trim()) return;
    change((s) => addWorkItem(s, draft, new Date()), { now: true });
    setDraft('');
  };
  return { draft, add, box: { value: draft, onChangeText: setDraft, onSubmitEditing: add, returnKeyType: 'done', placeholder: 'e.g. Rushed the second chorus' } as const };
}

/** What's on the list, then what's been fixed, behind a button. */
function Items({ song, change }: { song: Song; change: Change }) {
  const [showFixed, setShowFixed] = useState(false);
  const fixed = fixedWorkItems(song);
  return (
    <>
      {openWorkItems(song).map((item) => (
        <Item key={item.id} item={item} change={change} />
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
      {showFixed ? fixed.map((item) => <Item key={item.id} item={item} change={change} />) : null}
    </>
  );
}

/** The list at the end of the Lyrics tab: typed under its name, and added with Return or the +. */
export function WorkOnBlock({ song, change }: { song: Song; change: Change }) {
  const { draft, add, box } = useAdding(change);
  return (
    <QuietField title="To work on" label="Add something to work on" onAdd={draft.trim() ? add : undefined} {...box}>
      {(song.workOn ?? []).length > 0 ? <Items song={song} change={change} /> : null}
    </QuietField>
  );
}

/** The whole list in a sheet over the performance view, opened from its toolbar to jot something down. */
export function WorkOnSheet({ open, onClose, song, change }: { open: boolean; onClose: () => void; song: Song; change: Change }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const insets = useSafeAreaInsets();
  const { draft, add, box } = useAdding(change);
  return (
    <SheetModal visible={open} onClose={onClose}>
      <SheetHeader title="To work on" onDone={onClose} />
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.sm, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          <Field label="Add something to work on" style={{ flex: 1 }} autoFocus {...box} />
          <Button title="Add" disabled={!draft.trim()} onPress={add} />
        </View>
        <Items song={song} change={change} />
      </ScrollView>
    </SheetModal>
  );
}
