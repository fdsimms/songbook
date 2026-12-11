import React, { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SongAudio } from '../../../modules/song-audio';
import { addTake, clipsUsingTake, editTake, removeTake, takeToNewTrack } from '../../core/song';
import { newId } from '../../core/id';
import { shortDateTime } from '../../core/dates';
import { errorDetail } from '../../core/failure';
import { formatTime } from '../../core/timeline';
import type { Song, Take } from '../../core/types';
import { PEAK_BUCKET, usePeaks } from '../../state/peaks';
import { shareTake } from '../../state/share';
import type { Storage } from '../../state/storage';
import type { Transport } from '../../state/useTransport';
import { Body, Button, Card, Chip, Divider, Empty, Field, Icon, IconButton } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';
import { Waveform } from '../Waveform';
import { TakeMarks } from './TakeMarks';
import { SynthVersion } from './SynthVersion';
import { WriteDown } from './WriteDown';

type Change = (fn: (s: Song) => Song, opts?: { now?: boolean }) => void;

/**
 * Every recording made for the song, newest first, like a voice memo list, with the big record
 * button at the bottom. A take can be played, starred, renamed, put on a track in Layers, written down
 * as lyrics, turned into a synth version or a pad (a new take), or deleted. A moment can be marked while a take records or plays (src/core/marks.ts).
 * Once any take is starred, the list can be narrowed to the starred ones.
 */
export function TakesPane({
  song,
  change,
  flush,
  transport,
  storage,
}: {
  song: Song;
  change: Change;
  /** Writes the song now (`useSong`); the song as written, or null when that failed. */
  flush: () => Promise<Song | null>;
  transport: Transport;
  storage: Storage | null;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<string | null>(null);
  const [strays, setStrays] = useState<string[]>([]);
  const [recovering, setRecovering] = useState(false);
  // Set at once, so a second tap before the button shows it's busy does nothing.
  const recoveringNow = useRef(false);
  const [starredOnly, setStarredOnly] = useState(false);
  // Files of deleted takes, kept until the song without them is saved: not strays meanwhile.
  const deleting = useRef(new Set<string>());
  const anyStarred = song.takes.some((t) => t.starred);
  // Unstarring the last starred take shows every take again, rather than an empty list.
  const onlyStarred = starredOnly && anyStarred;
  const takes = [...song.takes].reverse().filter((t) => !onlyStarred || t.starred);
  const recording = transport.mode === 'recording';

  // Recordings in the folder that the song doesn't list (see `Library.strayRecordings`).
  useEffect(() => {
    if (!storage || recording) return;
    let live = true;
    storage.library
      .strayRecordings(song)
      .then((s) => live && setStrays(s.filter((f) => !deleting.current.has(f))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [storage, song, recording]);

  async function recoverStrays() {
    if (!storage || !SongAudio || recoveringNow.current) return;
    recoveringNow.current = true;
    setRecovering(true);
    const engine = SongAudio;
    const now = new Date();
    const found: Take[] = [];
    for (const file of strays) {
      const path = storage.library.path(song.id, file);
      try {
        await storage.ensureDownloaded(path);
        const duration = await engine.duration(path);
        found.push({ id: newId(now), file, name: 'Recovered take', duration, recordedAt: now.toISOString(), starred: false, note: '' });
      } catch {
        // Unreadable: leave it in the folder.
      }
    }
    // Never two takes for one file: deleting one would delete the other's recording.
    change((s) => found.reduce((acc, t) => (acc.takes.some((x) => x.file === t.file) ? acc : addTake(acc, t, now)), s), { now: true });
    setStrays([]);
    recoveringNow.current = false;
    setRecovering(false);
  }

  /**
   * Takes the take out of the song, and deletes its file once the song without it is saved. A save
   * that fails leaves the file, so the take can still be played if the song file still lists it.
   */
  async function deleteTake(take: Take) {
    const file = take.file;
    deleting.current.add(file);
    change((s) => removeTake(s, take.id, new Date()), { now: true });
    try {
      const saved = await flush();
      if (storage && saved && !saved.takes.some((t) => t.file === file)) await storage.library.removeFile(song.id, file);
    } catch {
      // Left in the folder; it's offered back with the other strays.
    } finally {
      deleting.current.delete(file);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md }}>
        {strays.length > 0 ? (
          <Card style={{ padding: space.md, gap: space.sm }}>
            <Body>
              {strays.length === 1 ? "1 recording in this song's folder isn't in its list." : `${strays.length} recordings in this song's folder aren't in its list.`}
            </Body>
            <Button title="Add them back" icon="arrow.uturn.backward" busy={recovering} onPress={() => void recoverStrays()} />
          </Card>
        ) : null}
        {song.takes.length > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32 }}>
            <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>
              {onlyStarred ? `${takes.length} starred` : takes.length === 1 ? '1 take' : `${takes.length} takes`}
            </Text>
            {anyStarred ? <Chip title="Starred" icon={onlyStarred ? 'star.fill' : 'star'} fallback="★" on={onlyStarred} onPress={() => setStarredOnly(!onlyStarred)} /> : null}
          </View>
        ) : null}
        {takes.length === 0 && !recording ? (
          <Empty icon="waveform" fallback="∿" title="No takes yet" body="Tap Record to catch an idea. Every recording for this song is kept here." />
        ) : (
          <Card>
            {takes.map((take, i) => (
              <View key={take.id}>
                {i > 0 ? <Divider inset={space.lg} /> : null}
                <TakeRow
                  song={song}
                  take={take}
                  open={open === take.id}
                  onToggle={() => setOpen(open === take.id ? null : take.id)}
                  playing={transport.playingTakeId === take.id}
                  playhead={transport.playingTakeId === take.id ? transport.takePosition : null}
                  disabled={recording}
                  onPlay={() => (transport.playingTakeId === take.id ? void transport.stop() : void transport.playTake(take))}
                  onPlayFrom={(at) => void transport.playTake(take, at)}
                  onMark={transport.mark}
                  change={change}
                  onDelete={() => void deleteTake(take)}
                  storage={storage}
                />
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
      <RecordBar transport={transport} bottom={insets.bottom} />
    </View>
  );
}

function TakeRow({
  song,
  take,
  open,
  onToggle,
  playing,
  playhead,
  disabled,
  onPlay,
  onPlayFrom,
  onMark,
  change,
  onDelete,
  storage,
}: {
  song: Song;
  take: Take;
  open: boolean;
  onToggle: () => void;
  playing: boolean;
  playhead: number | null;
  disabled: boolean;
  onPlay: () => void;
  onPlayFrom: (at: number) => void;
  onMark: () => void;
  change: Change;
  onDelete: () => void;
  storage: Storage | null;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const path = storage ? storage.library.path(song.id, take.file) : null;
  const peaks = usePeaks(path, storage?.ensureDownloaded ?? noDownload);
  const edit = (changes: Parameters<typeof editTake>[2]) => change((s) => editTake(s, take.id, changes, new Date()));

  function confirmDelete() {
    const used = clipsUsingTake(song, take.id);
    if (Platform.OS === 'web') return onDelete();
    Alert.alert(
      `Delete ${take.name}?`,
      used > 0 ? `It's also used ${used === 1 ? 'once' : `${used} times`} in Layers, and those clips will be removed too. This can't be undone.` : "This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: onDelete },
      ],
    );
  }

  return (
    <View style={{ paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <IconButton
          icon={playing ? 'stop.fill' : 'play.fill'}
          label={playing ? `Stop ${take.name}` : `Play ${take.name}`}
          onPress={onPlay}
          disabled={disabled}
          color={playing ? c.onAccent : c.accent}
          background={playing ? c.accent : c.accentSoft}
          diameter={40}
          fallback={playing ? '■' : '▶'}
        />
        <Pressable
          onPress={onToggle}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, opacity: pressed ? 0.6 : 1 })}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityHint={open ? 'Hides the options for this take' : 'Shows the options for this take'}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
              {take.name}
            </Text>
            <Text style={{ color: c.inkFaint, fontSize: size.small }}>{shortDateTime(take.recordedAt)}</Text>
          </View>
          <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>{formatTime(take.duration)}</Text>
          <Icon name={open ? 'chevron.up' : 'chevron.down'} color={c.inkFaint} size={12} fallback={open ? '⌃' : '⌄'} />
        </Pressable>
        {playing ? <IconButton icon="flag" label="Mark this moment" color={c.accent} onPress={onMark} fallback="⚑" /> : null}
        <IconButton
          icon={take.starred ? 'star.fill' : 'star'}
          label={take.starred ? 'Unstar' : 'Star'}
          color={take.starred ? c.accent : c.inkFaint}
          onPress={() => edit({ starred: !take.starred })}
          fallback={take.starred ? '★' : '☆'}
        />
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <Waveform
          peaks={peaks}
          bucket={PEAK_BUCKET}
          offset={0}
          length={take.duration}
          width={width}
          height={28}
          color={c.inkFaint}
          marks={take.marks?.map((m) => m.at)}
          markColor={c.accent}
          playhead={playhead}
        />
      </View>
      <TakeMarks take={take} editing={open} change={change} onPlayFrom={onPlayFrom} disabled={disabled} />
      {take.note && !open ? <Body soft>{take.note}</Body> : null}
      {open ? (
        <View style={{ gap: space.md, marginTop: space.xs }}>
          <Field label="Name" value={take.name} onChangeText={(name) => edit({ name })} placeholder="e.g. Chorus idea" returnKeyType="done" />
          <Field label="Note" optional value={take.note} onChangeText={(note) => edit({ note })} placeholder="e.g. Good feel, flat on the high note" multiline />
          <WriteDown song={song} take={take} storage={storage} change={change} />
          <SynthVersion song={song} take={take} peaks={peaks} storage={storage} change={change} disabled={disabled} />
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button title="Add to Layers" icon="square.stack.3d.up" onPress={() => change((s) => takeToNewTrack(s, take.id, new Date()), { now: true })} />
            <Button
              title="Share"
              icon="square.and.arrow.up"
              disabled={!storage}
              onPress={() =>
                storage &&
                void shareTake(song, take, storage).catch((e: unknown) => Alert.alert(`Couldn't share ${take.name}`, errorDetail(e)))
              }
            />
            <Button title="Delete" icon="trash" kind="danger" onPress={confirmDelete} disabled={disabled} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const noDownload = async () => undefined;

/** The big record button, the running time and the level meter. */
function RecordBar({ transport, bottom }: { transport: Transport; bottom: number }) {
  const c = useColors();
  const recording = transport.mode === 'recording';
  return (
    <View
      style={{
        alignItems: 'center',
        gap: space.sm,
        paddingTop: space.md,
        paddingBottom: Math.max(bottom, space.md),
        borderTopWidth: 1,
        borderTopColor: c.border,
        backgroundColor: c.surface,
      }}
    >
      {recording ? (
        <>
          <Text style={{ color: c.ink, fontSize: 28, fontWeight: weight.semibold, ...tabular }}>{formatTime(Math.max(0, transport.position))}</Text>
          <Meter level={transport.level} />
          <MarkButton transport={transport} />
        </>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={recording ? 'Stop recording' : 'Record a take'}
        onPress={() => (recording ? void transport.stop() : void transport.recordTake())}
        style={({ pressed }) => ({
          width: 72,
          height: 72,
          borderRadius: 36,
          borderWidth: 4,
          borderColor: c.border,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <View style={{ width: recording ? 28 : 54, height: recording ? 28 : 54, borderRadius: recording ? 6 : 27, backgroundColor: c.record }} />
      </Pressable>
      {!recording ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>Record a take</Text> : null}
      {!transport.available ? (
        <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'center', paddingHorizontal: space.lg }}>
          <Icon name="info.circle" color={c.inkFaint} size={14} fallback="i" />
          <Text style={{ color: c.inkFaint, fontSize: size.tiny }}>Recording works in the iPhone and Mac app.</Text>
        </View>
      ) : null}
    </View>
  );
}

/** "Mark this moment" while recording, and how many have been marked; the take gets them when it's saved. */
export function MarkButton({ transport }: { transport: Transport }) {
  const c = useColors();
  const n = transport.marksMade;
  return (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Button title="Mark this moment" icon="flag" kind="ghost" onPress={transport.mark} />
      {n > 0 ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{n === 1 ? '1 moment marked' : `${n} moments marked`}</Text> : null}
    </View>
  );
}

/** The microphone's level, so a too-quiet or clipping take shows while it records. */
export function Meter({ level }: { level: number }) {
  const c = useColors();
  const shown = Math.min(1, Math.sqrt(level));
  return (
    <View style={{ width: 200, height: 6, borderRadius: 3, backgroundColor: c.fill, overflow: 'hidden' }}>
      <View style={{ width: `${shown * 100}%`, height: 6, backgroundColor: level > 0.95 ? c.record : c.accent }} />
    </View>
  );
}
