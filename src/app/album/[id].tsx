import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { AlbumScreen } from '../../ui/screens/AlbumScreen';

export default function AlbumRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AlbumScreen key={id} id={id} />;
}
