import { NativeTabs } from 'expo-router/native-tabs';
import React from 'react';
import { useColors, useRoomy } from '../../ui/theme';

/**
 * The app's sections as the system's tab bar on a phone: Songs, Scraps, Guitar, Albums and setlists, and Ear
 * training. A song, an album, Settings and the rest are pushed over the tabs by the root stack. A roomy
 * window (an iPad, a Mac) hides the tab bar and lists the same sections in its sidebar (src/ui/Sidebar.tsx,
 * src/core/sidebar.ts). Each screen wraps itself in `TabScreen`, which handles its own insets, so the tabs'
 * automatic content insets are off.
 */
export default function TabsLayout() {
  const c = useColors();
  const roomy = useRoomy();
  return (
    <NativeTabs hidden={roomy} disableHiddenAnimation tintColor={c.ink}>
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Songs</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="music.note" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="scraps" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Scraps</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'tray.full', selected: 'tray.full.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="guitar" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Guitar</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'guitars', selected: 'guitars.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="setlists" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Albums</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="music.note.list" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="ear" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Ear training</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="ear" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
