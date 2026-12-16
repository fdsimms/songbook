import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { SongScreen } from '../../ui/screens/Song';

export default function SongRoute() {
  const { id, tab, take, merged } = useLocalSearchParams<{ id: string; tab?: string; take?: string; merged?: string }>();
  return <SongScreen key={id} id={id} startTab={tab === 'takes' || tab === 'layers' ? tab : undefined} startTake={take} mergedFrom={merged} />;
}
