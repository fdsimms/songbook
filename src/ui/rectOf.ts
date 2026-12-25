import type { HostInstance } from 'react-native';

/** Where a view is in the window, read at once: `measureInWindow` answers after the screen is drawn. The types don't have it, though the phone's views and a browser's both do. */
export function rectOf(node: HostInstance): { x: number; y: number; width: number; height: number } {
  return (node as unknown as { getBoundingClientRect(): { x: number; y: number; width: number; height: number } }).getBoundingClientRect();
}
