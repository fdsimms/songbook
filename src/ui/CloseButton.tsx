import { useRouter } from 'expo-router';
import React from 'react';
import { useKeyCommands } from '../state/keyCommands';
import { IconButton } from './kit';

/**
 * The X at the top right of a screen that opens as a sheet with the navigation bar's header (_layout.tsx).
 * Swiping down isn't something anyone can see, and a Mac has no swipe. Escape closes it too, as in `SheetModal`.
 */
export function CloseButton() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  useKeyCommands([{ input: 'escape', title: 'Close', run: close }], { priority: 10 });
  return <IconButton icon="xmark" label="Close" diameter={36} onPress={close} fallback="×" />;
}
