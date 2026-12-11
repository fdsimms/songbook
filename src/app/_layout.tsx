import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from '../state/AppState';
import { useRecordRequests } from '../state/useRecordRequests';
import { useColors } from '../ui/theme';

/** "Record an idea" pressed outside the app; inside AppProvider for the storage it needs. */
function RecordRequests() {
  useRecordRequests();
  return null;
}

/** The root: shared state, then a native stack of the song list, a song, the rummage bin, settings, albums and setlists, an album, the performance view and ear training. */
export default function RootLayout() {
  const c = useColors();
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="auto" />
        <RecordRequests />
        <Stack
          screenOptions={{
            headerTintColor: c.accent,
            headerTitleStyle: { color: c.ink },
            headerLargeTitleStyle: { color: c.ink },
            headerStyle: { backgroundColor: c.bg },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: c.bg },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'Songs', headerLargeTitle: true }} />
          <Stack.Screen name="song/[id]" options={{ title: '' }} />
          <Stack.Screen name="scraps" options={{ title: 'Scraps' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="deleted" options={{ title: 'Recently Deleted' }} />
          <Stack.Screen name="import" options={{ title: 'Add to a song', presentation: 'modal' }} />
          <Stack.Screen name="setlists" options={{ title: 'Albums and setlists' }} />
          <Stack.Screen name="album/[id]" options={{ title: '' }} />
          <Stack.Screen name="setlist/[id]" options={{ title: '' }} />
          <Stack.Screen name="perform/[id]" options={{ title: '' }} />
          <Stack.Screen name="ear" options={{ title: 'Ear training' }} />
        </Stack>
      </AppProvider>
    </SafeAreaProvider>
  );
}
