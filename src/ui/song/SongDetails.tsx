import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { capoOf, typedKey } from '../../core/chords';
import { isCover } from '../../core/cover';
import { editSong, isUntouched, UNTITLED } from '../../core/song';
import { TAP_RESET, tapTempo } from '../../core/timeline';
import { FASTEST_BPM, SLOWEST_BPM, STATUSES, type Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
<<<<<<< HEAD
import { OriginalRecordingRow } from './OriginalRecording';
=======
import { LyricsFontPicker } from './LyricsFontPicker';
>>>>>>> origin/main
import { Button, Field, Icon, NudgeRow, Segmented, Switch } from '../kit';
import { STATUS_LABEL } from '../StatusBadge';
import { SONG_COLORS, songColorOf, type SongColorKey } from '../../core/songColor';
import { radius, size, space, useColors, useIsDark, weight } from '../theme';
import type { Change } from '../../state/useSong';

/** How a time signature is usually written for this many beats in a bar. */
const METER: Record<number, string> = { 2: '2/4', 3: '3/4', 4: '4/4', 6: '6/8' };

/**
 * The song's title, status, key, tempo and beats in a bar, at the top of the Lyrics tab. Once a song
 * has been touched at all (lyrics, a take, a title) they fold into one row of badges, so the words are
 * what the tab opens on; the row opens them again. Only a song New song just made starts with them open.
 */
/** The tempo typed in the field, or null when it's blank or outside what the metronome takes. */
function bpmOf(text: string): number | null {
  const n = Number(text);
  return text.trim() && Number.isFinite(n) && n >= SLOWEST_BPM && n <= FASTEST_BPM ? Math.round(n) : null;
}

export function SongDetails({ song, change, transport }: { song: Song; change: Change; transport: Transport }) {
  const c = useColors();
  const [open, setOpen] = useState(isUntouched(song));
  const [bpmText, setBpmText] = useState(song.bpm ? String(song.bpm) : '');
  const bpmRefused = bpmText.trim() !== '' && bpmOf(bpmText) === null;
  // A tempo changed elsewhere (merged in from the Mac, Tap tempo) shows in the field, unless what's typed already says it.
  useEffect(() => {
    setBpmText((t) => (bpmOf(t) === song.bpm ? t : song.bpm ? String(song.bpm) : ''));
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
      METER[song.beatsPerBar] ? `${METER[song.beatsPerBar]} time` : `${song.beatsPerBar} beats a bar`,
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
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Field label="Key" optional value={song.key} onChangeText={(key) => edit({ key: typedKey(key) })} placeholder="e.g. G, Am or Bb" autoCapitalize="none" autoCorrect={false} style={{ flex: 1 }} />
        <Field
          label="Tempo (BPM)"
          optional
          value={bpmText}
          onChangeText={(t) => {
            setBpmText(t);
            edit({ bpm: bpmOf(t) });
          }}
          placeholder="e.g. 92"
          keyboardType="number-pad"
          style={{ flex: 1 }}
        />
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
        <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Beats in a bar</Text>
        <Segmented options={['2', '3', '4', '6'].map((v) => ({ value: v, label: v }))} value={String(song.beatsPerBar)} onChange={(v) => edit({ beatsPerBar: Number(v) })} />
        {bpmRefused ? (
          <Text style={{ color: c.danger, fontSize: size.small }}>{`The tempo has to be from ${SLOWEST_BPM} to ${FASTEST_BPM} BPM.`}</Text>
        ) : !song.bpm ? (
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>Add a tempo for the metronome and count-in.</Text>
        ) : null}
      </View>
      <LyricsFontPicker value={song.lyricsFont} onChange={(lyricsFont) => edit({ lyricsFont })} />
      <ColorPicker value={songColorOf(song).key} onChange={(color) => edit({ color })} />
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'center' }}>
        <Button title="Tap tempo" icon="hand.tap" accessibilityLabel="Tap tempo. Tap along with the song at least three times to set the tempo." onPress={tapAlong} />
        {clickButton}
        <View style={{ flex: 1 }} />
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
