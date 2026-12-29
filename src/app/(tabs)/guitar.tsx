import React from 'react';
import { GuitarScreen } from '../../ui/screens/Guitar';
import { TabScreen } from '../../ui/TabScreen';

export default function GuitarRoute() {
  return (
    <TabScreen tab="/guitar">
      <GuitarScreen />
    </TabScreen>
  );
}
