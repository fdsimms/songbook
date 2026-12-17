import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ScrapsScreen } from '../../ui/screens/Scraps';
import { TabScreen } from '../../ui/TabScreen';

export default function ScrapsRoute() {
  const { record, q } = useLocalSearchParams<{ record?: string; q?: string }>();
  return (
    <TabScreen tab="/scraps">
      <ScrapsScreen recordRequest={record} startQuery={q} />
    </TabScreen>
  );
}
