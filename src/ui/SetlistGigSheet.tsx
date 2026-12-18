import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { capoOf } from '../core/chords';
import { COLUMN } from '../core/layout';
import { gigOf, setGig } from '../core/setlist';
import { UNTITLED } from '../core/song';
import type { Setlist } from '../core/types';
import { useSong } from '../state/useSong';
import { Body, Button, NudgeRow } from './kit';
import { SheetHeader } from './SheetHeader';
import { SheetModal } from './SheetModal';
import { KeyField } from './song/KeyPicker';
import { size, space, useColors, useContentMax } from './theme';

/**
 * The key and capo one song of a setlist is played in for the gig (src/core/setlist.ts `setGig`), opened
 * from the setlist's row. The song itself is never changed: under each control is what the song has.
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
  const { song } = useSong(songId);
  const gig = gigOf(setlist, songId);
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
            <View style={{ flexDirection: 'row' }}>
              <Button title="Use the song's key and capo" kind="ghost" disabled={gig.key === undefined && gig.capo === undefined} onPress={() => set({ key: null, capo: null })} />
            </View>
          </>
        )}
      </ScrollView>
    </>
  );
}
