/**
 * The app's sections: the five in the tab bar on a phone (`TAB_SECTIONS`, the `(tabs)` group's routes) and,
 * in a roomy window (an iPad, a Mac window), the same five with Activity and Settings in the sidebar down
 * its left side, where the tab bar is hidden. It shows beside these screens only; a song, an album, a
 * setlist and the performance view take the whole window. It is drawn over the stack, which is always the
 * window's full width: these screens leave its width clear and the others cover it, so nothing is resized
 * when the route changes and the screen being left doesn't reflow before the next shows.
 */
export const SIDEBAR_SECTIONS = ['/', '/scraps', '/guitar', '/setlists', '/ear', '/activity', '/settings'] as const;

export type SidebarSection = (typeof SIDEBAR_SECTIONS)[number];

/** The sections that are tabs (src/app/(tabs)): the rest are pushed over them. */
export const TAB_SECTIONS = ['/', '/scraps', '/guitar', '/setlists', '/ear'] as const;

export type TabSection = (typeof TAB_SECTIONS)[number];

export function isSidebarSection(path: string): path is SidebarSection {
  return (SIDEBAR_SECTIONS as readonly string[]).includes(path);
}

export function isTabSection(path: string): path is TabSection {
  return (TAB_SECTIONS as readonly string[]).includes(path);
}

/** Whether the root stack's route named `name` (`(tabs)`, `settings`, `song/[id]`) is one of the sidebar's sections; the tabs all are. */
export function isSidebarRoute(name: string): boolean {
  return name === '(tabs)' || isSidebarSection(`/${name}`);
}

/**
 * How picking `to` in the sidebar moves from `from`, so it never piles up sections: the tabs are at the
 * bottom, and at most one other section (Activity, Settings) sits on them. Between tabs it switches tab;
 * from a section over them back to a tab it closes that section and switches; from a tab to a section it's
 * pushed on; from one section over the tabs to another it takes that one's place. From a song or anything else that
 * isn't a section (a keyboard shortcut reaches Settings from there), Settings and Activity are pushed over it, so
 * Back returns to it.
 */
export function sidebarMove(from: string, to: SidebarSection): 'none' | 'switchTab' | 'closeToTab' | 'push' | 'replace' {
  if (from === to) return 'none';
  if (isTabSection(to)) return isTabSection(from) ? 'switchTab' : 'closeToTab';
  return isTabSection(from) || !isSidebarSection(from) ? 'push' : 'replace';
}
