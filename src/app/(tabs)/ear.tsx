import React from 'react';
import { EarTrainingScreen } from '../../ui/screens/EarTraining';
import { TabScreen } from '../../ui/TabScreen';

export default function EarRoute() {
  return (
    <TabScreen tab="/ear">
      <EarTrainingScreen />
    </TabScreen>
  );
}
