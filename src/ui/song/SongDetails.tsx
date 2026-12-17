import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { capoOf } from '../../core/chords';
import { isStandardTuning, tuningLabel } from '../../core/tuning';
import { isCover } from '../../core/cover';
import { COLUMN } from '../../core/layout';
import { editSong, isUntouched, UNTITLED } from '../../core/song';
import { feltName, signatureLabel } from '../../core/timeSignature';
import { tempoLabel, tempoRangeText, typedTempo } from '../../core/timeline';
import { STATUSES, type Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { OriginalRecordingRow } from './OriginalRecording';
import { Button, Field, Icon, Label, Segmented } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { TimeSignature } from './TimeSignature';
import { CountInRow } from './CountInRow';
import { BarOneRow } from './BarOneRow';
import { DottedClickRow } from './DottedClickRow';
import { countInBadge } from '../../core/countIn';
import { ArtistField, CapoRow, CoverKeyHint, InstrumentalRow, OriginalKeyField, SongKeyField, TuningRow, WhoseSongField } from './SongFields';
import { DetectKey, DetectTakes, DetectTempo, useDetect } from './DetectPanel';
import { useTempoEntry } from './useTempoEntry';
import { STATUS_LABEL } from '../StatusBadge';
import { SONG_COLORS, songColorOf, type SongColorKey } from '../../core/songColor';
import { radius, size, space, useColors, useContentMax, useIsDark, weight } from '../theme';
import { SheetModal } from '../SheetModal';
import type { Change } from '../../state/useSong';

/**
 * Where the Song details sheet opens: `title` with the name selected (a new song), or one of the
 * settings the Lyrics tab's row shows, with the Music part first. Absent opens it at the top.
 */
export type DetailsAt = 'title' | 'key' | 'tempo' | 'capo' | 'tuning' | 'signature' | 'countIn';

/** Opens the Song details sheet, from anywhere on the song screen (the song screen provides it). */
export const SongDetailsContext = createContext<((at?: DetailsAt) => void) | null>(null);

/**
 * The song's details in one sheet, opened from the song screen's More menu, Search, the Lyrics tab's
 * row, or a message that needs one of them: what the song is (title, original or cover, status,
 * color) and what it's played in (key, tempo, capo, time signature). Nothing else edits them. The
 * lyrics font is the Lyrics tab's own (`LyricsFontPicker`).
 */
export function SongDetailsSheet({ open, at, onClose, song, change, transport }: { open: boolean; at: DetailsAt | null; onClose: () => void; song: Song; change: Change; transport: Transport }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const insets = useSafeAreaInsets();
  return (
    <SheetModal visible={open} onClose={onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>Song details</BigTitle>
          </View>
          <HeaderButton icon="checkmark" label="Done" onPress={onClose} fallback="✓" />
        </View>
        <DetailsForm song={song} change={change} transport={transport} at={at} />
      </ScrollView>
    </SheetModal>
  );
}

function DetailsForm({ song, change, transport, at }: { song: Song; change: Change; transport: Transport; at: DetailsAt | null }) {
  const c = useColors();
  const tempo = useTempoEntry(song, change);
  const edit = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));
  // iOS drops selectTextOnFocus when the field takes focus as the sheet mounts, so a new song's made-up
  // name is also selected by hand once the field is up (the sheet mounts fresh on every open). The
  // selection is let go as soon as the person types or moves the cursor.
  const [titleSelection, setTitleSelection] = useState<{ start: number; end: number } | undefined>(undefined);
  const selectTitle = useRef(at === 'title' && (isUntouched(song) || song.title === UNTITLED));
  useEffect(() => {
    if (!selectTitle.current) return;
    const id = setTimeout(() => setTitleSelection({ start: 0, end: song.title.length }), 150);
    return () => clearTimeout(id);
    // Only the title as the sheet opened: later typing must not be selected again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const detect = useDetect(song, change, transport.mode === 'recording');
  // The click is the sheet's own: closing the sheet (Done or swiping it down) stops it, since nothing outside shows it's running.
  const latestTransport = useRef(transport);
  latestTransport.current = transport;
  useEffect(
    () => () => {
      if (latestTransport.current.clicking) void latestTransport.current.stop();
    },
    [],
  );

  const what = (
    <View style={{ gap: space.md }}>
      <Label>Song</Label>
      <Field
        label="Title"
        value={song.title}
        onChangeText={(title) => {
          setTitleSelection(undefined);
          edit({ title });
        }}
        selection={titleSelection}
        onSelectionChange={(e) => {
          const { start, end } = e.nativeEvent.selection;
          if (titleSelection && (start !== titleSelection.start || end !== titleSelection.end)) setTitleSelection(undefined);
        }}
        autoFocus={at === 'title'}
        // A new song's made-up name is selected, so typing replaces it; a title left blank becomes "Untitled song".
        selectTextOnFocus={isUntouched(song) || song.title === UNTITLED}
        onBlur={() => {
          if (!song.title.trim()) edit({ title: UNTITLED });
        }}
        returnKeyType="done"
      />
      <WhoseSongField song={song} edit={edit} />
      <InstrumentalRow song={song} edit={edit} />
      {isCover(song) ? (
        <>
          <ArtistField song={song} edit={edit} />
          <OriginalRecordingRow song={song} change={change} />
          <OriginalKeyField song={song} edit={edit} />
          <CoverKeyHint />
        </>
      ) : null}
      <View style={{ gap: space.xs }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Status</Text>
        <Segmented options={STATUSES.map((v) => ({ value: v, label: STATUS_LABEL[v] }))} value={song.status} onChange={(status) => edit({ status })} />
      </View>
      <ColorPicker value={songColorOf(song).key} onChange={(color) => edit({ color })} />
    </View>
  );

  const played = (
    <View style={{ gap: space.md }}>
      <Label>Music</Label>
      <DetectTakes detect={detect} />
      <View style={{ gap: space.sm }}>
        <SongKeyField song={song} edit={edit} />
        <DetectKey detect={detect} />
      </View>
      <View style={{ gap: space.sm }}>
        <Field
          label={feltName(song) ? `Tempo (${feltName(song)}s a minute)` : 'Tempo (BPM)'}
          optional
          value={tempo.text}
          onChangeText={tempo.type}
          onBlur={() => void tempo.save()}
          onSubmitEditing={() => void tempo.save()}
          autoFocus={at === 'tempo'}
          placeholder="e.g. 92"
          keyboardType="number-pad"
        />
        {tempo.refused ? (
          <Text style={{ color: c.danger, fontSize: size.small }}>{tempoRangeText(song)}</Text>
        ) : tempo.blocked ? (
          <Text style={{ color: c.danger, fontSize: size.small }}>{tempo.blocked}</Text>
        ) : !song.bpm ? (
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>Add a tempo for the metronome and count-in.</Text>
        ) : null}
        <DetectTempo detect={detect} transport={transport} />
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button title="Tap tempo" icon="hand.tap" accessibilityLabel="Tap tempo. Tap along with the song at least three times to set the tempo." onPress={tempo.tap} />
          <Button
            title={transport.clicking ? 'Stop click' : 'Play click'}
            icon={transport.clicking ? 'stop.fill' : 'metronome'}
            // Stop stays available while clicking, even with the tempo cleared to type a new one.
            disabled={!transport.clicking && ((!song.bpm && typedTempo(tempo.text, song) === null) || transport.mode === 'recording')}
            // A tempo typed or tapped and not saved yet is saved first, and clicked at.
            onPress={() => {
              if (transport.clicking) return void transport.stop();
              const bpm = tempo.save();
              void transport.playClick(bpm ?? undefined);
            }}
          />
        </View>
      </View>
      <CapoRow song={song} edit={edit} />
      <TuningRow song={song} edit={edit} />
      <BarOneRow song={song} change={change} playhead={transport.position} disabled={transport.mode === 'recording'} />
      <TimeSignature song={song} change={change} />
      <DottedClickRow song={song} change={change} />
      <CountInRow song={song} change={change} />
    </View>
  );

  // Opened at something it plays in, that part comes first, so it's in view without scrolling.
  const playedFirst = at !== null && at !== 'title';
  return (
    <View style={{ gap: space.xl }}>
      {playedFirst ? played : what}
      {playedFirst ? what : played}
    </View>
  );
}

/**
 * What the song is played in, at the top of the Lyrics tab: the key, the capo and the tuning when they're set, the
 * tempo and the time signature, as a row of badges. Each opens the Song details sheet at itself.
 */
export function SongSummary({ song }: { song: Song }) {
  const c = useColors();
  const open = useContext(SongDetailsContext);
  const key = song.key.trim();
  const badges: { label: string; at: DetailsAt }[] = [];
  if (key) badges.push({ label: `Key of ${key}`, at: 'key' });
  if (capoOf(song.capo) > 0) badges.push({ label: `Capo ${capoOf(song.capo)}`, at: 'capo' });
  if (!isStandardTuning(song.tuning)) badges.push({ label: tuningLabel(song.tuning), at: 'tuning' });
  if (song.bpm) badges.push({ label: tempoLabel(song), at: 'tempo' });
  badges.push({ label: `${signatureLabel(song)} time`, at: 'signature' });
  const countIn = countInBadge(song);
  if (countIn) badges.push({ label: countIn, at: 'countIn' });
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
      {badges.map((b) => (
        <Pressable
          key={b.at}
          accessibilityRole="button"
          accessibilityHint="Opens Song details"
          disabled={!open}
          onPress={() => open?.(b.at)}
          style={({ pressed }) => ({ backgroundColor: c.fill, borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}
        >
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{b.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The button under a message that a part of the song needs its tempo: opens Song details at the tempo. */
export function OpenSongDetails({ at = 'tempo' }: { at?: DetailsAt }) {
  const open = useContext(SongDetailsContext);
  if (!open) return null;
  return (
    <View style={{ flexDirection: 'row' }}>
      <Button title="Open Song details" onPress={() => open(at)} />
    </View>
  );
}

/**
 * The song's color, as a row of swatches: it colors the song's band, its tile in the lists and the
 * performance view. A song starts with one picked from its id (src/core/songColor.ts).
 */
function ColorPicker({ value, onChange }: { value: SongColorKey; onChange: (color: SongColorKey) => void }) {
  const c = useColors();
  const dark = useIsDark();
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Color</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {SONG_COLORS.map((color) => {
          const on = color.key === value;
          return (
            <Pressable
              key={color.key}
              accessibilityRole="radio"
              accessibilityLabel={color.name}
              accessibilityState={{ checked: on }}
              hitSlop={4}
              onPress={() => onChange(color.key)}
              style={({ pressed }) => ({
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: on ? (dark ? color.dark : color.light) : 'transparent',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color.light, alignItems: 'center', justifyContent: 'center' }}>
                {on ? <Icon name="checkmark" color="#FFFFFF" size={14} fallback="✓" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
