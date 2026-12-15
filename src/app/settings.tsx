import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { SettingsScreen } from '../ui/screens/Settings';

export default function SettingsRoute() {
  // The group a search result opens Settings at (src/core/settingsIndex.ts).
  const { at } = useLocalSearchParams<{ at?: string }>();
  return <SettingsScreen at={at || undefined} />;
}
