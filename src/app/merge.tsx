import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { MergePicker } from '../ui/screens/MergePicker';

export default function MergeRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MergePicker fromId={id} />;
}
