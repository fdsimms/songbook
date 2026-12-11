import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ScrapsScreen } from '../ui/screens/Scraps';

export default function ScrapsRoute() {
  const { record } = useLocalSearchParams<{ record?: string }>();
  return <ScrapsScreen recordRequest={record} />;
}
