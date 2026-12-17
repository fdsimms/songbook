import React from 'react';
import { leftOutNotice } from '../../core/muteSolo';
import type { Song } from '../../core/types';
import { Body } from '../kit';
import { size } from '../theme';

/**
 * On Share's mix and alarm sound: which tracks mute or solo leave out of what's shared, since it's mixed
 * as the song plays now (src/core/muteSolo.ts). Nothing when every track is in it.
 */
export function LeftOutNotice({ song }: { song: Pick<Song, 'tracks'> }) {
  const notice = leftOutNotice(song);
  return notice ? (
    <Body soft style={{ fontSize: size.small }}>
      {notice}
    </Body>
  ) : null;
}
