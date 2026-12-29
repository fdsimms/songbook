import type { Href, useRouter } from 'expo-router';
import { isTabSection } from '../core/sidebar';

/**
 * Opens `href` from anywhere: a tab (Songs, Scraps, Guitar, Albums and setlists, Ear training, src/app/(tabs)) by
 * closing whatever is over the tabs and switching to it, anything else by pushing it. Pushing a tab's route
 * from a song would put a second set of tabs over the song, with no Back on any of them.
 */
export function openRoute(router: ReturnType<typeof useRouter>, href: Href): void {
  const path = typeof href === 'string' ? href.split('?')[0] : 'pathname' in href ? href.pathname : '';
  if (!isTabSection(path)) {
    router.push(href);
    return;
  }
  if (router.canDismiss()) router.dismissAll();
  router.navigate(href);
}
