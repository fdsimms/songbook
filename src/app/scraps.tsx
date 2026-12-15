import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ScrapsScreen } from '../ui/screens/Scraps';

export default function ScrapsRoute() {
  const { record, q } = useLocalSearchParams<{ record?: string; q?: string }>();
  return <ScrapsScreen recordRequest={record} startQuery={q} />;
}
