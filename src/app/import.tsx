import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ImportPicker } from '../ui/screens/ImportPicker';

export default function ImportRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ImportPicker itemId={id} />;
}
