import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { masteringOf, trackFileName } from '../../core/albumMaster';
import { failureText } from '../../core/failure';
import { COLUMN } from '../../core/layout';
import { dbLabel } from '../../core/loudness';
import { loudnessTarget } from '../../core/mixdown';
import type { Album, Song } from '../../core/types';
import { shareAlbum } from '../../state/albumMaster';
import { useApp } from '../../state/AppState';
import { Body, Button, Card, Divider, Notice, Row, Segmented, Switch } from '../kit';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { FORMAT_OPTIONS } from '../song/ShareChoices';
import { AlbumLeftOut } from './AlbumLeftOut';
import { size, space, useColors, useContentMax, weight } from '../theme';

/**
 * Share album: the file each song becomes, in the format picked (this device's, as for Share mix), the
 * whole album as one file too if asked, and the share sheet with all of them and the cover art.
 */
export function ShareAlbumSheet({ open, onClose, album, songs }: { open: boolean; onClose: () => void; album: Album; songs: Song[] }) {
  const c = useColors();
  const contentWidth = useContentMax(COLUMN.list);
  const insets = useSafeAreaInsets();
  const { storage, settings, updateSettings } = useApp();
  const [whole, setWhole] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const mastering = masteringOf(album);
  const target = loudnessTarget(mastering.loudness);
  const ext = settings.mixFormat === 'wav' ? 'wav' : 'm4a';

  async function share() {
    if (!storage) return;
    setNote(null);
    setStep('Getting ready');
    try {
      const result = await shareAlbum(album, songs, storage, { format: settings.mixFormat, whole }, setStep);
      if (!result.ok) setNote(result.reason);
    } catch (e) {
      setNote(failureText("Couldn't make the album's files.", e));
    } finally {
      setStep(null);
    }
  }

  return (
    <Modal visible={open} presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>Share album</BigTitle>
          </View>
          <HeaderButton icon="xmark" label="Done" onPress={onClose} fallback="×" />
        </View>

        <View style={{ gap: space.xs + 2 }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>File</Text>
          <Segmented options={FORMAT_OPTIONS} value={settings.mixFormat} onChange={(mixFormat) => void updateSettings({ mixFormat })} />
        </View>

        <View style={{ gap: space.sm }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Files</Text>
          <Card>
            {songs.map((song, i) => (
              <View key={song.id}>
                {i > 0 ? <Divider inset={space.lg} /> : null}
                <Text style={{ color: c.ink, fontSize: size.body, paddingHorizontal: space.lg, paddingVertical: space.sm + 2 }}>{`${trackFileName(i + 1, song.title)}.${ext}`}</Text>
              </View>
            ))}
          </Card>
          <Body soft style={{ fontSize: size.small }}>
            {target === null ? 'Each song as loud as it was mixed.' : `Each song at ${dbLabel(target)} LUFS, with your trims.`}
          </Body>
          {album.cover ? (
            <Body soft style={{ fontSize: size.small }}>
              The cover art is shared with them.
            </Body>
          ) : null}
        </View>

        <Card>
          <Row title="The whole album as one file" subtitle="With what goes between songs">
            <Switch value={whole} onValueChange={setWhole} accessibilityLabel="The whole album as one file" />
          </Row>
        </Card>

        <AlbumLeftOut songs={songs} />
        {note ? <Notice text={note} onDismiss={() => setNote(null)} /> : null}
        <Button title={songs.length === 1 ? 'Share 1 song' : `Share ${songs.length} songs`} icon="square.and.arrow.up" kind="primary" busy={step !== null} disabled={!storage || songs.length === 0} onPress={() => void share()} />
        {step ? (
          <Body soft style={{ fontSize: size.small, textAlign: 'center' }}>
            {step}
          </Body>
        ) : null}
      </ScrollView>
    </Modal>
  );
}
