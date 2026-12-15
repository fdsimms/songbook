import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { capoOf, typedKey } from '../../core/chords';
import { isCover } from '../../core/cover';
import { editSong, isUntouched, UNTITLED } from '../../core/song';
import { signatureLabel } from '../../core/timeSignature';
import { TAP_RESET, tapTempo, TEMPO_RANGE, typedBpm } from '../../core/timeline';
import { STATUSES, type Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { OriginalRecordingRow } from './OriginalRecording';
import { LyricsFontPicker } from './LyricsFontPicker';
import { Button, Field, Icon, NudgeRow, Segmented, Switch } from '../kit';
import { TimeSignature } from './TimeSignature';
import { DetectKey, DetectTakes, DetectTempo, useDetect } from './DetectPanel';
import { STATUS_LABEL } from '../StatusBadge';
import { SONG_COLORS, songColorOf, type SongColorKey } from '../../core/songColor';
import { radius, size, space, useColors, useIsDark, weight } from '../theme';
import type { Change } from '../../state/useSong';

/**
 * The song's title, status, key, tempo and beats in a bar, at the top of the Lyrics tab. Once a song
 * has been touched at all (lyrics, a take, a title) they fold into one row of badges, so the words are
 * what the tab opens on; the row opens them again. Only a song New song just made starts with them open.
 */
export function SongDetails({ song, change, transport, openAt }: { song: Song; change: Change; transport: Transport; /** Changes each time Song details is picked in Spotlight, which opens them. */ openAt?: number }) {
  const c = useColors();
  const [open, setOpen] = useState(isUntouched(song));
  useEffect(() => {
    if (openAt) setOpen(true);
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
    const badges = [
      isCover(song) ? 'Cover' : null,
      song.instrumental ? 'Instrumental' : null,
      STATUS_LABEL[song.status],
      isCover(song) && song.originalKey?.trim() ? `Original in ${song.originalKey.trim()}` : null,
      song.key.trim() ? `Key of ${song.key.trim()}` : null,
      song.bpm ? `${song.bpm} BPM` : null,
      capoOf(song.capo) > 0 ? `Capo ${capoOf(song.capo)}` : null,
      `${signatureLabel(song)} time`,
    ].filter((b): b is string => !!b);
    return (
      <View style={{ gap: space.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Song details: ${badges.join(', ')}`}
          accessibilityHint="Opens the details so you can change them"
          onPress={() => setOpen(true)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, opacity: pressed ? 0.6 : 1 })}
        >
          <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
            {badges.map((b) => (
              <View key={b} style={{ backgroundColor: c.fill, borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 4 }}>
                <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{b}</Text>
              </View>
            ))}
          </View>
          <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.medium }}>Details</Text>
          <Icon name="chevron.down" color={c.accent} size={12} fallback="⌄" />
        </Pressable>
        {transport.clicking ? <View style={{ flexDirection: 'row' }}>{clickButton}</View> : null}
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
      <View style={{ gap: space.xs }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Whose song</Text>
        <Segmented
          options={[
            { value: 'original', label: 'Original' },
            { value: 'cover', label: 'Cover' },
          ]}
          value={isCover(song) ? 'cover' : 'original'}
          onChange={(v) => edit({ kind: v === 'cover' ? 'cover' : undefined })}
        />
      </View>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Instrumental</Text>
          <Switch accessibilityLabel="Instrumental" value={!!song.instrumental} onValueChange={(instrumental) => edit({ instrumental: instrumental || undefined })} />
        </View>
        <Text style={{ color: c.inkFaint, fontSize: size.small }}>For a song with no singing. The Lyrics tab keeps its chords and sections.</Text>
      </View>
      {isCover(song) ? (
        <>
          <Field label="Artist" optional value={song.artist ?? ''} onChangeText={(artist) => edit({ artist })} placeholder="e.g. Oasis" autoCorrect={false} returnKeyType="done" />
          <OriginalRecordingRow song={song} change={change} />
          <Field label="Original key" optional value={song.originalKey ?? ''} onChangeText={(originalKey) => edit({ originalKey: typedKey(originalKey) })} placeholder="e.g. F#m" autoCapitalize="none" autoCorrect={false} returnKeyType="done" />
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>Key below is the key you play it in. Original key is the key the recording is in.</Text>
        </>
      ) : null}
      <View style={{ gap: space.xs }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Status</Text>
        <Segmented options={STATUSES.map((v) => ({ value: v, label: STATUS_LABEL[v] }))} value={song.status} onChange={(status) => edit({ status })} />
      </View>
      <DetectTakes detect={detect} />
      <View style={{ gap: space.sm }}>
        <Field label="Key" optional value={song.key} onChangeText={(key) => edit({ key: typedKey(key) })} placeholder="e.g. G, Am or Bb" autoCapitalize="none" autoCorrect={false} />
        <DetectKey detect={detect} />
      </View>
      <View style={{ gap: space.sm }}>
        <Field
          label="Tempo (BPM)"
          optional
          value={bpmText}
          onChangeText={(t) => {
            setBpmText(t);
            edit({ bpm: typedBpm(t) });
          }}
          placeholder="e.g. 92"
          keyboardType="number-pad"
        />
        <DetectTempo detect={detect} />
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button title="Tap tempo" icon="hand.tap" accessibilityLabel="Tap tempo. Tap along with the song at least three times to set the tempo." onPress={tapAlong} />
          {clickButton}
        </View>
      </View>
      <NudgeRow
        label="Capo"
        value={capoOf(song.capo) > 0 ? `Fret ${capoOf(song.capo)}` : 'None'}
        buttons={[
          { title: 'Lower', label: 'Move the capo down a fret', onPress: () => edit({ capo: capoOf(song.capo) - 1 }) },
          { title: 'Higher', label: 'Move the capo up a fret', onPress: () => edit({ capo: capoOf(song.capo) + 1 }) },
        ]}
      />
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
