import React, { useMemo } from 'react';
import { View } from 'react-native';
import { sungLabel, whereSung } from '../../core/sungLine';
import type { Song } from '../../core/types';
import type { Transport } from '../../state/useTransport';
import { Body, Button, Card } from '../kit';
import { space } from '../theme';
import { useBusy } from '../useBusy';

/**
 * Under a lyric line, from Where it's sung in the bar while typing: which take on the tracks sang it and where (src/core/sungLine.ts), with
 * playing from there and showing its clip on the Tracks tab. Nothing when no written-down take sings it.
 */
export function LineSung({ song, lineIndex, transport, onShow }: { song: Song; lineIndex: number; transport: Transport; onShow: (clipId: string, at: number) => void }) {
  const sung = useMemo(() => whereSung(song, lineIndex), [song.lyrics, song.tracks, song.takes, lineIndex]);
  const { busy, run } = useBusy();
  if (!sung) return null;
  return (
    <Card style={{ padding: space.md, gap: space.sm, marginVertical: space.xs }}>
      <Body>{sungLabel(song, sung)}</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          title="Play from there"
          icon="play.fill"
          kind="primary"
          small
          busy={busy.has('play')}
          disabled={transport.mode !== 'stopped'}
          onPress={() => void run('play', () => transport.playSong(sung.at))}
        />
        <Button title="Show on Tracks" icon="arrow.right" small onPress={() => onShow(sung.clipId, sung.at)} />
      </View>
      <Body soft>Found by matching the line's words to the words heard in the takes on the tracks.</Body>
    </Card>
  );
}
