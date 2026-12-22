import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import React from 'react';
import { useColors, useIsDark } from './theme';

/**
 * The navigation's colors, from the app's palette. Without them it paints its own light gray (in dark mode
 * too) behind the screens: the native tabs color each tab's view with it, so it shows wherever a screen is
 * shorter than the window for a moment, as under the tab bar on the way back from a pushed screen.
 */
export function NavigationColors({ children }: { children: React.ReactNode }) {
  const c = useColors();
  const dark = useIsDark();
  const base = dark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...base, colors: { primary: c.accent, background: c.bg, card: c.bg, text: c.ink, border: c.border, notification: c.danger } }}>
      {children}
    </ThemeProvider>
  );
}
