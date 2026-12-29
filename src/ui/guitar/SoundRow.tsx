import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { errorDetail, failureText, unreadFilesText } from '../../core/failure';
import { guitarChoices, isChanged, type Guitar, type GuitarChoice } from '../../core/guitar';
import { soundNameProblem, type SavedSound } from '../../core/savedSounds';
import type { Track } from '../../core/types';
import { followSavedSounds, pickGuitarSound, putBackGuitarSound, saveGuitarSound } from '../../state/guitarSounds';
import type { Storage } from '../../state/storage';
import { useSavedSounds } from '../../state/useSavedSounds';
import { Body, BusyMark, Button, Field, Icon, Notice, pressDim, tap } from '../kit';
import { MoreMenu } from '../MoreMenu';
import type { MenuItem } from '../menu';
import { radius, size, space, stroke, trackColors, useColors, useWideScale, weight } from '../theme';

/** Between a chip and the ring around the picked one. */
const RING_GAP = stroke.ring;
const CHIP_H = 44;

/**
 * The Guitar tab's sounds in a row that scrolls sideways, each in the color its amp and effects take: the ones it comes with, then
 * the person's own (src/core/guitar.ts `guitarChoices`). A dot marks a picked one that's been changed. The menu at the end of the
 * row, which stays put, saves it, puts it back, renames it or deletes it.
 */
export function SoundRow({ guitar, track, storage }: { guitar: Guitar; track: Track; storage: Storage | null }) {
  const c = useColors();
  const wide = useWideScale();
  const { sounds, unreadable, read, replace, drop } = useSavedSounds(storage);
  useEffect(() => followSavedSounds(sounds, read && unreadable === 0), [sounds, read, unreadable]);
  const choices = guitarChoices(sounds);
  const picked = choices.find((s) => s.id === track.id) ?? null;
  const saved = picked?.saved ?? null;
  const changed = isChanged(guitar, track, sounds);
  const [picking, setPicking] = useState<string | null>(null);
  const [naming, setNaming] = useState<'saving' | 'renaming' | null>(null);

  // The picked one is brought into view when the tab opens, and once one is saved.
  const row = useRef<ScrollViewInstance>(null);
  const shown = useRef<string | null>(null);
  const bring = (id: string, x: number) => {
    if (id !== track.id || shown.current === id) return;
    shown.current = id;
    row.current?.scrollTo({ x: Math.max(0, x - space.xxl), animated: false });
  };

  async function run(title: string, act: () => Promise<unknown>, id: string | null = null) {
    setPicking(id);
    try {
      await act();
    } catch (e) {
      Alert.alert(title, errorDetail(e));
    } finally {
      setPicking(null);
    }
  }

  function remove(gone: SavedSound) {
    Alert.alert(`Delete "${gone.name}"?`, 'Tracks that use it keep their effects. It goes from here and from the Sound menu in every song, on iPhone and Mac.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void storage?.library.deleteSound(gone.id).then(
            () => drop(gone.id),
            (e) => Alert.alert(`Couldn't delete ${gone.name}`, errorDetail(e)),
          ),
      },
    ]);
  }

  const items: MenuItem[] = [
    ...(saved && changed
      ? [{ title: `Save changes to ${saved.name}`, icon: 'square.and.arrow.down' as const, disabled: !storage, onPress: () => void run("Couldn't save the sound", async () => {
          const next = await saveGuitarSound(saved.name, saved);
          if (next) replace(next);
        }) }]
      : []),
    { title: saved ? 'Save as a new sound' : 'Save this sound', icon: 'plus' as const, disabled: !storage, onPress: () => setNaming('saving') },
    ...(changed ? [{ title: `Undo changes to ${track.name}`, icon: 'arrow.uturn.backward' as const, onPress: () => void run(`Couldn't undo the changes to ${track.name}`, () => putBackGuitarSound(track.id, saved)) }] : []),
    ...(saved
      ? [
          { title: `Rename ${saved.name}`, icon: 'pencil' as const, group: true, disabled: !storage, onPress: () => setNaming('renaming') },
          { title: `Delete ${saved.name}`, icon: 'trash' as const, destructive: true, disabled: !storage, onPress: () => remove(saved) },
        ]
      : []),
  ];

  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        {/* Out to the page's edge at the left, so a chip scrolls off the screen and not into the margin. */}
        <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" accessibilityLabel="Sounds" style={{ flex: 1, marginLeft: -space.lg }} contentContainerStyle={{ paddingLeft: space.lg - RING_GAP - stroke.ring, paddingRight: space.sm, gap: space.xs }}>
          {choices.map((s) => (
            <SoundChip key={s.id} choice={s} on={s.id === track.id} changed={s.id === track.id && changed} busy={picking === s.id} height={Math.round(CHIP_H * wide)} onPress={() => void run(`Couldn't use ${s.name}`, () => pickGuitarSound(s), s.id)} onPlaced={(x) => bring(s.id, x)} />
          ))}
          <Pressable accessibilityRole="button" accessibilityLabel="Save this sound" disabled={!storage} onPress={() => setNaming('saving')} style={pressDim({ margin: RING_GAP + stroke.ring, minHeight: Math.round(CHIP_H * wide), paddingHorizontal: space.lg, borderRadius: radius.md, justifyContent: 'center', backgroundColor: c.fill, cursor: 'pointer' })}>
            <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>Save this sound</Text>
          </Pressable>
        </ScrollView>
        <MoreMenu label={`More for ${track.name}`} title={track.name} message={unreadable > 0 ? unreadFilesText(unreadable, 'saved sound') : undefined} items={items} icon="ellipsis" color={c.ink} background={c.fill} diameter={36} />
      </View>
      {naming ? (
        <NameSound
          key={naming}
          was={naming === 'renaming' ? saved : null}
          sounds={sounds}
          onCancel={() => setNaming(null)}
          onSave={async (name) => {
            if (naming === 'renaming' && saved) {
              const next = { ...saved, name };
              await storage!.library.renameSound(next);
              replace(next);
            } else {
              const made = await saveGuitarSound(name, null);
              shown.current = null;
              if (made) replace(made);
            }
            setNaming(null);
          }}
        />
      ) : null}
    </View>
  );
}

function SoundChip({ choice, on, changed, busy, height, onPress, onPlaced }: { choice: GuitarChoice; on: boolean; changed: boolean; busy: boolean; height: number; onPress: () => void; onPlaced: (x: number) => void }) {
  const c = useColors();
  const name = <Text style={{ color: c.onTrack, fontSize: size.small, fontWeight: weight.bold }}>{choice.name}</Text>;
  return (
    // The ring is always there, so nothing moves as another is picked.
    <View onLayout={(e) => onPlaced(e.nativeEvent.layout.x)} style={{ borderWidth: stroke.ring, borderColor: on ? c.ink : 'transparent', borderRadius: radius.md + RING_GAP + stroke.ring, padding: RING_GAP }}>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={changed ? `${choice.name}, changed` : choice.name}
        accessibilityState={{ selected: on, busy }}
        onPress={() => {
          if (on) return;
          tap();
          onPress();
        }}
        style={pressDim({ minHeight: height, paddingHorizontal: space.lg, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: trackColors.block[choice.color % trackColors.block.length], cursor: 'pointer' })}
      >
        {busy ? <BusyMark color={c.onTrack}>{name}</BusyMark> : name}
        {changed ? <View style={{ position: 'absolute', top: space.xsm, right: space.xsm, width: 6, height: 6, borderRadius: radius.pill, backgroundColor: c.onTrack }} /> : null}
      </Pressable>
    </View>
  );
}

/** The name for a sound being saved, or a saved one's new one. */
function NameSound({ was, sounds, onSave, onCancel }: { was: SavedSound | null; sounds: readonly SavedSound[]; onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const c = useColors();
  const [name, setName] = useState(was?.name ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy) return;
    const wrong = soundNameProblem(name, sounds, was?.id ?? null);
    if (wrong) return setProblem(wrong);
    setBusy(true);
    try {
      await onSave(name.trim());
    } catch (e) {
      setProblem(failureText(was ? "Couldn't rename the sound." : "Couldn't save the sound.", e));
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.fill }}>
      {was ? null : <Body soft>Saves the amp and the effects under this name. Pick it here, or from the Sound menu on a track in any song, on iPhone or Mac.</Body>}
      <Field
        label="Name"
        value={name}
        onChangeText={(text) => {
          setName(text);
          setProblem(null);
        }}
        placeholder="e.g. My rhythm guitar"
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => void save()}
      />
      {problem ? <Notice text={problem} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button title={was ? 'Rename' : 'Save sound'} kind="primary" busy={busy} disabled={!name.trim()} onPress={() => void save()} />
        <Button title="Cancel" kind="ghost" onPress={onCancel} />
      </View>
    </View>
  );
}
