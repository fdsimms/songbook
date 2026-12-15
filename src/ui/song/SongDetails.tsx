import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { capoOf, prettyAccidentals } from '../../core/chords';
import { isCover } from '../../core/cover';
import { editSong, isUntouched, UNTITLED } from '../../core/song';
import { signatureLabel } from '../../core/timeSignature';
import { TAP_RESET, tapTempo, TEMPO_RANGE, typedBpm } from '../../core/timeline';
import { STATUSES, type Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { OriginalRecordingRow } from './OriginalRecording';
import { LyricsFontPicker } from './LyricsFontPicker';
import { Button, Field, Icon, Segmented } from '../kit';
import { TimeSignature } from './TimeSignature';
import { ArtistField, CapoRow, CoverKeyHint, InstrumentalRow, OriginalKeyField, PillEditor, SongKeyField, WhoseSongField, type PillFocus } from './PillEditor';
import { DetectKey, DetectTakes, DetectTempo, useDetect } from './DetectPanel';
import { STATUS_LABEL } from '../StatusBadge';
import { SONG_COLORS, songColorOf, type SongColorKey } from '../../core/songColor';
import { radius, size, space, useColors, useIsDark, weight } from '../theme';
import type { Change } from '../../state/useSong';

/**
 * The song's title, status, key, tempo and beats in a bar, at the top of the Lyrics tab. Once a song
 * has been touched at all (lyrics, a take, a title) they fold into one row of badges, so the words are
 * what the tab opens on; the row opens them again. Only a song New song just made starts with them open.
 * Each badge opens just its own fields under the row (`PillEditor`); "Details" opens them all.
 */
export function SongDetails({ song, change, transport, openAt }: { song: Song; change: Change; transport: Transport; /** Changes each time Song details is picked in Spotlight, which opens them. */ openAt?: number }) {
  const c = useColors();
  const [open, setOpen] = useState(isUntouched(song));
  const [focus, setFocus] = useState<PillFocus | null>(null);
  useEffect(() => {
    if (openAt) {
      setFocus(null);
      setOpen(true);
    }
  }, [openAt]);
  const [bpmText, setBpmText] = useState(song.bpm ? String(song.bpm) : '');
  const bpmRefused = bpmText.trim() !== '' && typedBpm(bpmText) === null;
  // A tempo changed elsewhere (merged in from the Mac, Tap tempo) shows in the field, unless what's typed already says it.
  useEffect(() => {
    setBpmText((t) => (typedBpm(t) === song.bpm ? t : song.bpm ? String(song.bpm) : ''));
  }, [song.bpm]);
  const edit = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));
  // When each Tap tempo tap landed, in seconds; `tapTempo` works the tempo out from the latest.
  const taps = useRef<number[]>([]);
  function tapAlong() {
    const now = Date.now() / 1000;
    const last = taps.current[taps.current.length - 1];
    taps.current = last !== undefined && now - last > TAP_RESET ? [now] : [...taps.current.slice(-15), now];
    const bpm = tapTempo(taps.current);
    if (bpm === null) return;
    setBpmText(String(bpm));
    edit({ bpm });
  }

  function changeBpmText(t: string) {
    setBpmText(t);
    edit({ bpm: typedBpm(t) });
  }

  const detect = useDetect(song, change, transport.mode === 'recording');

  const clickButton = (
    <Button
      title={transport.clicking ? 'Stop click' : 'Play click'}
      icon={transport.clicking ? 'stop.fill' : 'metronome'}
      // Stop stays available while clicking, even with the tempo cleared to type a new one.
      disabled={!transport.clicking && (!song.bpm || transport.mode === 'recording')}
      onPress={() => void (transport.clicking ? transport.stop() : transport.playClick())}
    />
  );

  if (!open) {
    const badges: { label: string; focus: PillFocus }[] = [
      // These two switch themselves off from their own card, so they stay while it's open instead of vanishing under the finger.
      isCover(song) || focus === 'cover' ? { label: 'Cover', focus: 'cover' as const } : null,
      song.instrumental || focus === 'instrumental' ? { label: 'Instrumental', focus: 'instrumental' as const } : null,
      { label: STATUS_LABEL[song.status], focus: 'status' as const },
      isCover(song) && song.originalKey?.trim() ? { label: `Original in ${prettyAccidentals(song.originalKey.trim())}`, focus: 'cover' as const } : null,
      song.key.trim() || focus === 'key' ? { label: song.key.trim() ? `Key of ${prettyAccidentals(song.key.trim())}` : 'Key', focus: 'key' as const } : null,
      // Stays while the tempo is being typed, so clearing the field doesn't remove the badge being edited.
      song.bpm || focus === 'tempo' ? { label: song.bpm ? `${song.bpm} BPM` : 'Tempo', focus: 'tempo' as const } : null,
      capoOf(song.capo) > 0 || focus === 'capo' ? { label: capoOf(song.capo) > 0 ? `Capo ${capoOf(song.capo)}` : 'Capo', focus: 'capo' as const } : null,
      { label: `${signatureLabel(song)} time`, focus: 'signature' as const },
    ].filter((b): b is { label: string; focus: PillFocus } => !!b);
    return (
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View accessibilityLabel={`Song details: ${badges.map((b) => b.label).join(', ')}`} style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
            {badges.map((b) => {
              const on = b.focus === focus;
              return (
                <Pressable
                  key={b.label}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: on }}
                  accessibilityHint="Shows just this setting so you can change it"
                  onPress={() => setFocus(on ? null : b.focus)}
                  style={({ pressed }) => ({ backgroundColor: on ? c.raised : c.fill, borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}
                >
                  <Text style={{ color: on ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{b.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Details"
            accessibilityHint="Opens all the song details so you can change them"
            onPress={() => {
              setFocus(null);
              setOpen(true);
            }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, opacity: pressed ? 0.6 : 1 })}
          >
            <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.medium }}>Details</Text>
            <Icon name="chevron.down" color={c.accent} size={12} fallback="⌄" />
          </Pressable>
        </View>
        {focus ? (
          <PillEditor
            focus={focus}
            song={song}
            change={change}
            bpmText={bpmText}
            onBpmText={changeBpmText}
            bpmRefused={bpmRefused}
            tapAlong={tapAlong}
            clickButton={clickButton}
            detect={detect}
            onDone={() => setFocus(null)}
          />
        ) : null}
        {transport.clicking && focus !== 'tempo' ? <View style={{ flexDirection: 'row' }}>{clickButton}</View> : null}
      </View>
    );
  }

  return (
    <View style={{ gap: space.md }}>
      <Field
        label="Title"
        value={song.title}
        onChangeText={(title) => edit({ title })}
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
      <DetectTakes detect={detect} />
      <View style={{ gap: space.sm }}>
        <SongKeyField song={song} edit={edit} />
        <DetectKey detect={detect} />
      </View>
      <View style={{ gap: space.sm }}>
        <Field
          label="Tempo (BPM)"
          optional
          value={bpmText}
          onChangeText={changeBpmText}
          placeholder="e.g. 92"
          keyboardType="number-pad"
        />
        <DetectTempo detect={detect} />
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button title="Tap tempo" icon="hand.tap" accessibilityLabel="Tap tempo. Tap along with the song at least three times to set the tempo." onPress={tapAlong} />
          {clickButton}
        </View>
      </View>
      <CapoRow song={song} edit={edit} />
      <View style={{ gap: space.xs }}>
        <TimeSignature song={song} change={change} />
        {bpmRefused ? (
          <Text style={{ color: c.danger, fontSize: size.small }}>{TEMPO_RANGE}</Text>
        ) : !song.bpm ? (
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>Add a tempo for the metronome and count-in.</Text>
        ) : null}
      </View>
      <LyricsFontPicker value={song.lyricsFont} onChange={(lyricsFont) => edit({ lyricsFont })} />
      <ColorPicker value={songColorOf(song).key} onChange={(color) => edit({ color })} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Button title="Done" kind="ghost" accessibilityLabel="Fold the song details away" onPress={() => setOpen(false)} />
      </View>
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
