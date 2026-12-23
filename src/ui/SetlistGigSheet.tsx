import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { capoOf } from '../core/chords';
import { COLUMN } from '../core/layout';
import { gigOf, LENGTH_REFUSED, playingLength, setGig, setGigLength, setGigNote, typedLength } from '../core/setlist';
import { UNTITLED } from '../core/song';
import { formatTime } from '../core/timeline';
import type { Setlist } from '../core/types';
import { useApp } from '../state/AppState';
import { useSong } from '../state/useSong';
import { Body, Button, Field, NudgeRow } from './kit';
import { SheetHeader } from './SheetHeader';
import { SheetModal } from './SheetModal';
import { KeyField } from './song/KeyPicker';
import { size, space, useColors, useContentMax } from './theme';

/**
 * How one song of a setlist is played for the gig (src/core/setlist.ts `SetlistGig`): its key and capo, how long
 * it takes and a note, opened from the setlist's row. The song itself is never changed: under each control is
 * what the song has.
 */
export function SetlistGigSheet({ songId, onClose, setlist, change }: { songId: string | null; onClose: () => void; setlist: Setlist; change: (fn: (s: Setlist) => Setlist) => void }) {
  return (
    <SheetModal visible={songId !== null} onClose={onClose}>
      {songId ? <GigForm songId={songId} setlist={setlist} change={change} onClose={onClose} /> : null}
    </SheetModal>
  );
}

function GigForm({ songId, onClose, setlist, change }: { songId: string; onClose: () => void; setlist: Setlist; change: (fn: (s: Setlist) => Setlist) => void }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.form);
  const insets = useSafeAreaInsets();
  const { songs } = useApp();
  const { song } = useSong(songId);
  const gig = gigOf(setlist, songId);
  const summary = songs.find((s) => s.id === songId);
  const usual = summary ? playingLength(summary, {}) : null;
  const set = (patch: { key?: string | null; capo?: number | null }) => song && change((s) => setGig(s, song, songId, patch, new Date()));
  const capo = gig.capo ?? capoOf(song?.capo);
  const hasKey = !!song?.key.trim();
  return (
    <>
      <SheetHeader title={song ? song.title.trim() || UNTITLED : ''} subtitle={`For ${setlist.name.trim() || 'this setlist'}`} onDone={onClose} />
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        {!song ? null : (
          <>
            {hasKey ? (
              <View style={{ gap: space.xs }}>
                <KeyField label="Key" value={gig.key ?? ''} onChange={(key) => set({ key: key || null })} placeholder={`The song's key, ${song.key.trim()}`} />
                <Text style={{ color: c.inkSoft, fontSize: size.small }}>{`The song is in ${song.key.trim()}.`}</Text>
              </View>
            ) : (
              <Body soft>This song has no key, so it can't be played in another one here. Set its key in Song details first.</Body>
            )}
            <View style={{ gap: space.xs }}>
              <NudgeRow
                inline
                label="Capo"
                value={capo > 0 ? `Fret ${capo}` : 'None'}
                buttons={[
                  { title: '\u2212', label: 'Move the capo down a fret', onPress: () => set({ capo: capo - 1 }) },
                  { title: '+', label: 'Move the capo up a fret', onPress: () => set({ capo: capo + 1 }) },
                ]}
              />
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{capoOf(song.capo) > 0 ? `The song has the capo on fret ${capoOf(song.capo)}.` : 'The song has no capo.'}</Text>
            </View>
            <LengthField length={gig.length} usual={usual} onChange={(seconds) => change((s) => setGigLength(s, songId, seconds, new Date()))} />
            <Field label="Note" optional multiline value={gig.note ?? ''} onChangeText={(note) => change((s) => setGigNote(s, songId, note, new Date()))} placeholder="e.g. Start alone, wait for the drums" />
            <Body soft>The note shows above the words when you perform it.</Body>
            <View style={{ flexDirection: 'row' }}>
              <Button title="Use the song's key and capo" kind="ghost" disabled={gig.key === undefined && gig.capo === undefined} onPress={() => set({ key: null, capo: null })} />
            </View>
          </>
        )}
      </ScrollView>
    </>
  );
}

/** How long the song takes, typed as minutes and seconds. What isn't a length says so and changes nothing. */
function LengthField({ length, usual, onChange }: { length: number | undefined; /** What its recordings say, in seconds. */ usual: number | null; onChange: (seconds: number | null) => void }) {
  const c = useColors();
  const [text, setText] = useState(length === undefined ? '' : formatTime(length));
  // Not while it's being typed: "3:" is on its way to being a length.
  const [typing, setTyping] = useState(false);
  const refused = !typing && typedLength(text) === undefined;
  return (
    <View style={{ gap: space.xs }}>
      <Field
        label="How long it takes"
        optional
        value={text}
        onChangeText={(t) => {
          setText(t);
          const seconds = typedLength(t);
          if (seconds !== undefined) onChange(seconds);
        }}
        onFocus={() => setTyping(true)}
        onBlur={() => setTyping(false)}
        keyboardType="numbers-and-punctuation"
        placeholder={usual === null ? 'e.g. 3:30' : formatTime(usual)}
      />
      <Text style={{ color: refused ? c.danger : c.inkSoft, fontSize: size.small }}>{refused ? LENGTH_REFUSED : usual === null ? 'The song has no recording to go by.' : `Its recording is ${formatTime(usual)} long.`}</Text>
    </View>
  );
}
