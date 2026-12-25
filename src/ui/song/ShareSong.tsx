import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showChord } from '../../core/chords';
import { chordProText, lyricsText } from '../../core/chordSheetText';
import { shortDateTime } from '../../core/dates';
import { errorDetail, failureText } from '../../core/failure';
import { COLUMN } from '../../core/layout';
import { shareOffer } from '../../core/shareOffer';
import { formatTime } from '../../core/timeline';
import type { Settings, Song } from '../../core/types';
import { printSong } from '../../state/print';
import { shareMix, shareTake } from '../../state/share';
import type { Storage } from '../../state/storage';
import { shareText, shareTextFile } from '../../state/textFiles';
import { Group, Notice, Row } from '../kit';
import { SheetHeader } from '../SheetHeader';
import { SheetModal } from '../SheetModal';
import { space, useColors, useContentMax } from '../theme';

/**
 * Share, the first thing in a song's More menu: everything the song can be sent as, on one sheet. The words
 * as text, a ChordPro file or a printed page (src/core/chordSheetText.ts, src/state/print.ts), and its
 * recordings as one mix or a take. A row that can't be sent yet says why. Each track as a file and an alarm
 * sound are on the Tracks tab's own Share (SharePanel.tsx), with the mix's settings.
 */
export function useShareSong({ song, storage, settings, stop }: { song: Song | null; storage: Storage | null; settings: Settings; /** Stops the song playing: a mix is made by the engine it plays on. */ stop: () => Promise<unknown> }): { open: () => void; print: () => Promise<void>; sheet: React.ReactNode } {
  const [shown, setShown] = useState(false);
  const print = async () => {
    if (!song) return;
    try {
      await printSong(song, settings);
    } catch (e) {
      Alert.alert("Couldn't print the song", errorDetail(e));
    }
  };
  return {
    open: () => setShown(true),
    print,
    sheet: song ? (
      <SheetModal visible={shown} onClose={() => setShown(false)}>
        <SheetHeader title="Share" subtitle={song.title} onDone={() => setShown(false)} />
        <ShareRows song={song} storage={storage} settings={settings} stop={stop} print={print} />
      </SheetModal>
    ) : null,
  };
}

function ShareRows({ song, storage, settings, stop, print }: { song: Song; storage: Storage | null; settings: Settings; stop: () => Promise<unknown>; print: () => Promise<void> }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.form);
  const [making, setMaking] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const offer = shareOffer(song);

  async function send(what: string, failure: string, work: () => Promise<string | null | void>) {
    if (making) return;
    setMaking(what);
    setFailed(null);
    try {
      setFailed((await work()) || null);
    } catch (e) {
      setFailed(failureText(failure, e));
    } finally {
      setMaking(null);
    }
  }

  const sendMix = () =>
    send('mix', "Couldn't make the mix.", async () => {
      await stop();
      const made = await shareMix(song, storage!, settings);
      return made.ok ? null : made.reason;
    });
  const text = () => lyricsText(song, (chord, key) => showChord(chord, settings.chordView, { ...song, key }));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
      {failed ? <Notice text={failed} onDismiss={() => setFailed(null)} /> : null}
      <Group title="Lyrics and chords">
        <Offer title="Text" what="Chords above the words" refused={offer.words} making={making === 'text'} onPress={() => void send('text', "Couldn't share the lyrics.", () => shareText(text(), song.title))} />
        <Offer title="ChordPro file" what="For other chord sheet apps" refused={offer.words} making={making === 'chordPro'} onPress={() => void send('chordPro', "Couldn't share the ChordPro file.", () => shareTextFile(chordProText(song), song.title, 'cho'))} />
        {/* The web preview's print would print the page itself. */}
        {Platform.OS === 'web' ? null : <Offer title="Print or save as PDF" refused={offer.words} making={making === 'print'} onPress={() => void send('print', "Couldn't print the song.", print)} />}
      </Group>
      <Group title="Recordings">
        <Offer title="The mix" what={making === 'mix' ? 'Making the mix' : 'Every track in one audio file'} refused={offer.mix} making={making === 'mix'} onPress={() => void sendMix()} />
        <Offer
          title="A take"
          what={offer.takes.length === 1 ? 'The one take' : `Pick one of ${offer.takes.length}`}
          refused={offer.takes.length === 0 ? 'There are no takes yet. Record one on the Takes tab.' : null}
          making={false}
          expanded={picking}
          onPress={() => setPicking(!picking)}
        />
        {picking
          ? offer.takes.map((take) => (
              <Offer
                key={take.id}
                inset
                title={take.name}
                what={[shortDateTime(take.recordedAt), formatTime(take.duration)].filter(Boolean).join(', ')}
                refused={null}
                making={making === take.id}
                onPress={() => void send(take.id, "Couldn't share the take.", () => shareTake(song, take, storage!))}
              />
            ))
          : null}
      </Group>
    </ScrollView>
  );
}

/** One thing to send. With a reason it can't be, it says so and isn't a button. */
function Offer({ title, what, refused, making, onPress, expanded, inset }: { title: string; what?: string; refused: string | null; making: boolean; onPress: () => void; expanded?: boolean; inset?: boolean }) {
  const c = useColors();
  return (
    <View style={{ paddingLeft: inset ? space.lg : 0 }}>
      <Row title={title} subtitle={refused ?? what} onPress={refused ? undefined : onPress} expanded={expanded}>
        {making ? <ActivityIndicator color={c.inkSoft} /> : null}
      </Row>
    </View>
  );
}
