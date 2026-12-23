import React from 'react';
import { useApp } from '../state/AppState';
import { Notice } from './kit';

/** On each list kept with the songs, when they're in iCloud Drive and it can't be reached (signed out, or turned off for Tinpan): without it the list reads as empty. Nothing otherwise. */
export function SongsAway() {
  const away = useApp().storage?.songsAway;
  return away ? <Notice text="iCloud Drive isn't available, so what you keep there isn't shown. Sign in to iCloud and turn on iCloud Drive in the Settings app. Anything you make now is kept on this device, and joins the rest when iCloud Drive is back." /> : null;
}
