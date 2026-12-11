import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { SongScreen } from '../../ui/screens/Song';

export default function SongRoute() {
  const { id, record } = useLocalSearchParams<{ id: string; record?: string }>();
  return <SongScreen key={id} id={id} startRecording={record === '1'} />;
}
