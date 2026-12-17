import React from 'react';
import { Songs } from '../../ui/screens/Songs';
import { TabScreen } from '../../ui/TabScreen';

export default function SongsRoute() {
  return (
    <TabScreen tab="/">
      <Songs />
    </TabScreen>
  );
}
