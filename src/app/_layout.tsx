// First, so every Text and TextInput draws in the chosen font before anything renders (src/ui/AppFont.tsx).
import { AppearanceScope } from '../ui/AppFont';
import '../state/dateStyle';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../state/AppState';
import { useGuitarHost } from '../state/guitar';
import { useActivityFile } from '../state/useActivityFile';
import { useRecordRequests } from '../state/useRecordRequests';
import { NowPlayingDock } from '../ui/NowPlayingBar';
import { isSidebarRoute } from '../core/sidebar';
import { Sidebar, SIDEBAR_W, useSidebarVisible } from '../ui/Sidebar';
import { SpotlightHost } from '../ui/Spotlight';
import { AppKeys } from '../ui/AppKeys';
import { CloseButton } from '../ui/CloseButton';
import { NavigationColors } from '../ui/NavigationColors';
import { ScreenError, ScreenErrorBoundary } from '../ui/ScreenError';
import { View } from 'react-native';
import { useColors, useIsDark, useRoomy } from '../ui/theme';

/**
 * The tabs (the song list first, src/app/(tabs)) are under every other screen, also when the app is
 * opened straight to one (a song from the Recent songs widget): without them that screen is the only one
 * in the stack, with nothing to go back to.
 */
export const unstable_settings = { anchor: '(tabs)' };

/** "Record an idea" pressed outside the app; inside AppProvider for the storage it needs. */
function RecordRequests() {
  useRecordRequests();
  return null;
}

/** Activity's entries kept on the device (src/state/useActivityFile.ts). */
function ActivityFile() {
  useActivityFile();
  return null;
}

/** The guitar (src/state/guitar.ts), kept on across every screen. */
function GuitarHost() {
  useGuitarHost(useApp().storage);
  return null;
}

/**
 * The screens, in a native stack: the tabs at the bottom (the song list, Scraps, the guitar, albums and setlists, ear
 * training, src/app/(tabs)/_layout.tsx), then a song, settings, an album, a setlist and the performance
 * view pushed over them. Each draws its own top (src/ui/ScreenHeader.tsx), so the stack's
 * bar is hidden, except over Add to a song and Merge into a song, which open as sheets. A song still playing from a closed
 * screen shows in a bar under them (src/ui/NowPlayingBar.tsx). Search opens over any of them as a sheet
 * (src/ui/Spotlight.tsx), from a screen's search button or Command-K.
 */
function Screens() {
  const c = useColors();
  const dark = useIsDark();
  // Turned sideways, the notch and the rounded corners sit inside the window: every screen keeps clear of them.
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarVisible();
  const roomy = useRoomy();
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <RecordRequests />
      <ActivityFile />
      <GuitarHost />
      <SpotlightHost />
      <AppKeys />
      {/* A roomy window lists the sections in a sidebar beside the song list, Scraps, Settings and the rest (src/ui/Sidebar.tsx). */}
      <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flex: 1, minWidth: 0 }}>
      <NowPlayingDock>
        <Stack
          // A screen that breaks says so in its own place, with the ones under it still there.
          screenLayout={({ route, children }) => <ScreenErrorBoundary screen={route.name}>{children}</ScreenErrorBoundary>}
          screenOptions={({ route }) => ({
            headerShown: false,
            // iOS 26 makes the swipe back work from anywhere on the screen by default, which takes every
            // sideways drag (the sliders, a clip's handles, the EQ graph) from what is under the finger.
            // Off, it works from the left edge only.
            fullScreenGestureEnabled: false,
            headerTintColor: c.accent,
            headerTitleStyle: { color: c.ink },
            headerStyle: { backgroundColor: c.bg },
            headerShadowVisible: false,
            // A roomy window switches screens in place, as a desktop app does.
            animation: roomy ? 'none' : 'default',
            // The sidebar is drawn over the stack (src/core/sidebar.ts), so the sections leave its width clear themselves.
            contentStyle: { backgroundColor: c.bg, paddingLeft: roomy && isSidebarRoute(route.name) ? SIDEBAR_W : insets.left, paddingRight: insets.right },
          })}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="song/[id]" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="font" />
          <Stack.Screen name="lyrics-font" />
          <Stack.Screen name="microphone" />
          <Stack.Screen name="delay" />
          <Stack.Screen name="deleted" />
          <Stack.Screen name="import" options={{ title: 'Add to a song', presentation: 'modal', headerShown: true, animation: 'default', headerRight: () => <CloseButton /> }} />
          <Stack.Screen name="merge" options={{ title: 'Merge into a song', presentation: 'modal', headerShown: true, animation: 'default', headerRight: () => <CloseButton /> }} />
          <Stack.Screen name="album/[id]" />
          <Stack.Screen name="mastering/[id]" />
          <Stack.Screen name="setlist/[id]" />
          <Stack.Screen name="perform/[id]" />
          <Stack.Screen name="activity" />
          <Stack.Screen name="licenses" />
          <Stack.Screen name="walkthrough" options={{ presentation: 'modal', animation: 'default' }} />
        </Stack>
      </NowPlayingDock>
      </View>
      {sidebar ? <Sidebar /> : null}
      </View>
    </>
  );
}

/** What's left when something outside any one screen breaks. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ScreenError screen="The whole app" error={error} onRetry={() => void retry()} />;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <AppearanceScope>
          <NavigationColors>
            <Screens />
          </NavigationColors>
        </AppearanceScope>
      </AppProvider>
    </SafeAreaProvider>
  );
}
