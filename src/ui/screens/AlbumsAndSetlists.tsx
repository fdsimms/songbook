import React, { useState } from 'react';
import { View } from 'react-native';
import { Pills } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { space } from '../theme';
import { AlbumList } from './Albums';
import { SetlistList } from './Setlists';

type Tab = 'albums' | 'setlists';

/** The two ways of putting songs in order: albums and EPs (track order) and setlists (playing order), as two tabs. */
export function AlbumsAndSetlists() {
  const [tab, setTab] = useState<Tab>('albums');
  const top = (
    <View style={{ paddingBottom: space.sm }}>
      <Pills<Tab>
        fill
        options={[
          { value: 'albums', label: 'Albums' },
          { value: 'setlists', label: 'Setlists' },
        ]}
        value={tab}
        onChange={setTab}
      />
    </View>
  );
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Albums and setlists" />
      {tab === 'albums' ? <AlbumList top={top} /> : <SetlistList top={top} />}
    </View>
  );
}
