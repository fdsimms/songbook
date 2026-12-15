import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, Text, View } from 'react-native';
import { shortDateTime } from '../../core/dates';
import { currentMixVersion, deleteMixVersion, mixChanged, mixVersionsOf, nextMixName, renameMixVersion, saveMixVersion, switchMixVersion, updateMixVersion } from '../../core/mixVersions';
import { tracksTuning } from '../../core/tune';
import type { MixVersion, Song, Track } from '../../core/types';
import type { Change } from '../../state/useSong';
import { useTuneStatus } from '../../state/useTune';
import { Body, Button, Card, Field, Icon, IconButton, PanelHeader } from '../kit';
import { size, space, useColors, weight } from '../theme';
import { SONG_REVERB_H } from './SongReverbPanel';
import { MixLaneCell } from './MixLaneCell';

/**
 * Mix versions (src/core/mixVersions.ts): the mix kept under names, a row on the Layers tab beside
 * Whole mix and Compare. Its panel lists them; a tap switches to one, so switching while the song
 * plays is how two are compared. Save changes keeps the mix playing now in the current version, and Revert to saved puts the saved one back.
 * A track whose pitch correction a switch changed is tuned again in the background (src/state/useTune.ts),
 * and the panel says so until it's done, so two versions aren't compared before one sounds as it should.
 */

/** Its row beside the track headers. */
export function MixVersionsHeader({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Mix versions"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        height: SONG_REVERB_H,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        paddingHorizontal: space.sm,
        backgroundColor: selected ? c.fill : c.accentSoft,
      }}
    >
      <Icon name="square.on.square" size={14} color={c.accent} fallback="◧" />
      <Text numberOfLines={2} style={{ flex: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
        Mix versions
      </Text>
    </Pressable>
  );
}

/** Its lane on the timeline: the version playing, or that none is saved; a tap opens the panel too. */
export function MixVersionsLane({ song, width, selected, onPress }: { song: Song; width: number; selected: boolean; onPress: () => void }) {
  const c = useColors();
  const current = currentMixVersion(song);
  const count = mixVersionsOf(song).length;
  const text = current ? (mixChanged(song, current) ? `${current.name} (changed since saved)` : current.name) : count > 0 ? `${count} saved` : 'None saved';
  return (
    <MixLaneCell label="Mix versions" width={width} selected={selected} onPress={onPress}>
      <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
        {text}
      </Text>
    </MixLaneCell>
  );
}

export function MixVersionsPanel({ song, change, disabled, onDone }: { song: Song; change: Change; disabled: boolean; onDone: () => void }) {
  const versions = mixVersionsOf(song);
  const current = currentMixVersion(song);
  const [open, setOpen] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <PanelHeader kind="Mix versions" onClose={onDone} />
      <Body soft>
        A version keeps every track's volume, left and right, mute, changes over the song, effects, plugins, group and pitch correction, with the song reverb, the song echo and the whole mix. It
        doesn't keep the recordings, where they sit, Clean up or the notes you changed with Edit notes. Tap a version to switch to it, while the song plays to compare them. Undo goes back to the
        mix you had.
      </Body>
      {versions.map((v) => (
        <VersionRow
          key={v.id}
          song={song}
          version={v}
          playing={current?.id === v.id}
          open={open === v.id}
          disabled={disabled}
          onOpen={() => setOpen(open === v.id ? null : v.id)}
          change={change}
        />
      ))}
      {tracksTuning(song).map((t) => (
        <TrackTuning key={t.id} track={t} />
      ))}
      {naming !== null ? (
        <View style={{ gap: space.sm }}>
          <Field label="Name" value={naming} onChangeText={setNaming} placeholder={`e.g. ${nextMixName(song)}`} autoFocus returnKeyType="done" />
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button
              title="Save"
              kind="primary"
              onPress={() => {
                change((s) => saveMixVersion(s, naming, new Date()), { now: true });
                setNaming(null);
              }}
            />
            <Button title="Cancel" kind="ghost" onPress={() => setNaming(null)} />
          </View>
        </View>
      ) : (
        <Button title="Save this mix as a version" icon="plus" kind="primary" disabled={disabled} onPress={() => setNaming('')} />
      )}
    </Card>
  );
}

/** A track that doesn't sound as its pitch correction is set yet: being tuned, or why it couldn't be (src/state/useTune.ts). */
function TrackTuning({ track }: { track: Track }) {
  const c = useColors();
  const status = useTuneStatus(track.id);
  if (status && !status.making) return <Body soft>{`Couldn't tune ${track.name}. ${status.failed}`}</Body>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <ActivityIndicator size="small" color={c.inkSoft} />
      <Body soft style={{ flex: 1 }}>{`Tuning ${track.name}. Wait for it to finish before comparing.`}</Body>
    </View>
  );
}

function VersionRow({
  song,
  version: v,
  playing,
  open,
  disabled,
  onOpen,
  change,
}: {
  song: Song;
  version: MixVersion;
  playing: boolean;
  open: boolean;
  disabled: boolean;
  onOpen: () => void;
  change: Change;
}) {
  const c = useColors();
  const [name, setName] = useState<string | null>(null);
  const changed = playing && mixChanged(song, v);
  const saved = shortDateTime(v.savedAt);
  // Saved before versions kept pitch correction: switching to it leaves pitch correction as it is.
  const noTune = !v.keepsTune && song.tracks.some((t) => t.tune);

  function confirmDelete() {
    const remove = () => change((s) => deleteMixVersion(s, v.id, new Date()), { now: true });
    if (Platform.OS === 'web') return remove();
    Alert.alert(`Delete ${v.name}?`, 'The mix playing now stays as it is.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);
  }

  return (
    <View style={{ gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? `${v.name}, playing now` : `Switch to ${v.name}`}
          disabled={disabled || playing}
          onPress={() => change((s) => switchMixVersion(s, v.id, new Date()), { now: true })}
          style={{ flex: 1, gap: 2 }}
        >
          <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{v.name}</Text>
          {saved ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{`Saved ${saved}`}</Text> : null}
          {noTune ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>Doesn't keep pitch correction</Text> : null}
          {playing ? <Text style={{ color: c.song, fontSize: size.small, fontWeight: weight.semibold }}>Playing now</Text> : null}
          {changed ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>Changed since saved</Text> : null}
        </Pressable>
        {!playing ? (
          <Button title="Switch" small disabled={disabled} onPress={() => change((s) => switchMixVersion(s, v.id, new Date()), { now: true })} />
        ) : null}
        <IconButton icon="ellipsis" label={`More for ${v.name}`} color={c.inkSoft} diameter={32} onPress={onOpen} fallback="⋯" />
      </View>
      {changed ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Revert to saved" disabled={disabled} style={{ flex: 1 }} onPress={() => change((s) => switchMixVersion(s, v.id, new Date()), { now: true })} />
          <Button title="Save changes" kind="primary" disabled={disabled} style={{ flex: 1 }} onPress={() => change((s) => updateMixVersion(s, v.id, new Date()), { now: true })} />
        </View>
      ) : null}
      {open && name === null ? (
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button title="Rename" icon="pencil" small onPress={() => setName(v.name)} />
          <Button title="Delete" icon="trash" kind="danger" small onPress={confirmDelete} />
        </View>
      ) : null}
      {open && name !== null ? (
        <View style={{ gap: space.sm }}>
          <Field label="Name" value={name} onChangeText={setName} autoFocus returnKeyType="done" />
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button
              title="Save"
              kind="primary"
              disabled={!name.trim()}
              onPress={() => {
                change((s) => renameMixVersion(s, v.id, name, new Date()), { now: true });
                setName(null);
              }}
            />
            <Button title="Cancel" kind="ghost" onPress={() => setName(null)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
