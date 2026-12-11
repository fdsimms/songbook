import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { SetlistScreen } from '../../ui/screens/SetlistScreen';

export default function SetlistRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SetlistScreen key={id} id={id} />;
}
