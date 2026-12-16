import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { AlbumMasteringScreen } from '../../ui/screens/AlbumMastering';

export default function MasteringRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AlbumMasteringScreen key={id} id={id} />;
}
