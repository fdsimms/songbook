import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Says `text` aloud when VoiceOver is on. iOS has no live regions (`accessibilityLiveRegion` is Android's and the
 * web's), so what appears without being tapped, a message or an undo's note, is silent unless it's said here. Never
 * said as a recording starts: on the phone's speaker it would be recorded.
 */
export function announce(text: string): void {
  // Queued, so it follows what VoiceOver says of the button just pressed instead of being cut off by it.
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
}

/** Says `text` when it appears and each time it changes; `n` says the same words again (a second undo of the same kind). */
export function useAnnounced(text: string | null | undefined, n?: number): void {
  useEffect(() => {
    if (text) announce(text);
  }, [text, n]);
}
