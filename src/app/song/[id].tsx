import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { SongScreen } from '../../ui/screens/Song';

export default function SongRoute() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  return <SongScreen key={id} id={id} startTab={tab === 'takes' || tab === 'layers' ? tab : undefined} />;
}
