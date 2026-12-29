import { Tabs } from 'expo-router/js-tabs';
import React from 'react';
import { Text, type ColorValue } from 'react-native';
import { size, useColors, useRoomy } from '../../ui/theme';

/**
 * The tabs in the web preview: a plain bottom tab bar standing in for the phone's (src/app/(tabs)/_layout.tsx),
 * whose web fallback draws its bar over the top of the screen. Hidden in a roomy window, as on the iPad and
 * the Mac, where the sidebar lists the sections.
 */
export default function TabsLayout() {
  const c = useColors();
  const roomy = useRoomy();
  const icon = (glyph: string) =>
    function TabIcon({ color }: { color: ColorValue }) {
      return <Text style={{ color, fontSize: size.heading }}>{glyph}</Text>;
    };
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.ink,
        tabBarInactiveTintColor: c.inkFaint,
        tabBarStyle: roomy ? { display: 'none' } : { backgroundColor: c.surface, borderTopColor: c.border },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Songs', tabBarIcon: icon('♪') }} />
      <Tabs.Screen name="scraps" options={{ title: 'Scraps', tabBarIcon: icon('▤') }} />
      <Tabs.Screen name="guitar" options={{ title: 'Guitar', tabBarIcon: icon('♬') }} />
      <Tabs.Screen name="setlists" options={{ title: 'Albums', tabBarIcon: icon('☰') }} />
      <Tabs.Screen name="ear" options={{ title: 'Ear training', tabBarIcon: icon('♫') }} />
    </Tabs>
  );
}
