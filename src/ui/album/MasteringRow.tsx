import React from 'react';
import { masteringOf } from '../../core/albumMaster';
import type { Album } from '../../core/types';
import { Card, Row } from '../kit';
import { LOUDNESS_OPTIONS } from '../song/ShareChoices';
import { BETWEEN_SUMMARY } from './MasteringChoices';

/** The album's way to its Mastering screen: how loud it's shared and what goes between songs, a line each. */
export function MasteringRow({ album, onOpen }: { album: Album; onOpen: () => void }) {
  const mastering = masteringOf(album);
  const loudness = LOUDNESS_OPTIONS.find((o) => o.value === mastering.loudness)?.label ?? '';
  return (
    <Card>
      <Row title="Mastering" subtitle={`${loudness}\n${BETWEEN_SUMMARY[mastering.between]}`} onPress={onOpen} />
    </Card>
  );
}
