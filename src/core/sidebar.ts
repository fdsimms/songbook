/**
 * The sidebar of a roomy window (an iPad, a Mac window): the app's sections, the way a desktop app lists
 * them down its left side instead of a row of buttons on the song list. It shows beside these screens
 * only; a song, an album, a setlist and the performance view take the whole window.
 */
export const SIDEBAR_SECTIONS = ['/', '/scraps', '/setlists', '/ear', '/activity', '/settings'] as const;

export type SidebarSection = (typeof SIDEBAR_SECTIONS)[number];

export function isSidebarSection(path: string): path is SidebarSection {
  return (SIDEBAR_SECTIONS as readonly string[]).includes(path);
}

/**
 * How picking `to` in the sidebar moves the stack from `from`, so it never piles up sections: the song
 * list is always at the bottom, and at most one other section sits on it. Back to the list dismisses
 * down to it; from the list a section is pushed on; from another section it takes that one's place.
 */
export function sidebarMove(from: string, to: SidebarSection): 'none' | 'dismissToList' | 'push' | 'replace' {
  if (from === to) return 'none';
  if (to === '/') return 'dismissToList';
  return from === '/' ? 'push' : 'replace';
}
