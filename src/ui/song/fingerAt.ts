import type { GestureResponderEvent } from 'react-native';

/**
 * Where the finger is on the page, from a raw touch event (`onTouchStart`, `onTouchMove`). iOS puts it on the
 * event as well as on each touch, but the web preview's events only have it on the touches.
 */
export function fingerAt(e: GestureResponderEvent): { x: number; y: number } {
  const { pageX, pageY } = e.nativeEvent.touches[0] ?? e.nativeEvent;
  return { x: pageX, y: pageY };
}
