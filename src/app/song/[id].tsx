import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { SongScreen } from '../../ui/screens/Song';

export default function SongRoute() {
  const { id, record, tab } = useLocalSearchParams<{ id: string; record?: string; tab?: string }>();
  return <SongScreen key={id} id={id} startRecording={record === '1'} startTab={tab === 'takes' || tab === 'layers' ? tab : undefined} />;
}
