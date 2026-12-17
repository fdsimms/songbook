import React from 'react';
import { AlbumsAndSetlists } from '../../ui/screens/AlbumsAndSetlists';
import { TabScreen } from '../../ui/TabScreen';

export default function AlbumsAndSetlistsRoute() {
  return (
    <TabScreen tab="/setlists">
      <AlbumsAndSetlists />
    </TabScreen>
  );
}
