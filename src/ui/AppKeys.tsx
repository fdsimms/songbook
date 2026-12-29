import { useRouter } from 'expo-router';
import { useKeyCommands } from '../state/keyCommands';
import { useGoToSection } from './Sidebar';

/**
 * The shortcuts a Mac app has everywhere: ⌘1 to ⌘5 for the sections in the order the sidebar lists them,
 * ⌘, for Settings and ⌘[ for Back. Below every screen's own (priority -1), so a screen can take one of these keys.
 */
export function AppKeys() {
  const router = useRouter();
  const go = useGoToSection();
  useKeyCommands(
    [
      { input: '1', modifiers: ['command'], title: 'Songs', run: () => go('/') },
      { input: '2', modifiers: ['command'], title: 'Scraps', run: () => go('/scraps') },
      { input: '3', modifiers: ['command'], title: 'Albums and setlists', run: () => go('/setlists') },
      { input: '4', modifiers: ['command'], title: 'Guitar', run: () => go('/guitar') },
      { input: '5', modifiers: ['command'], title: 'Ear training', run: () => go('/ear') },
      { input: ',', modifiers: ['command'], title: 'Settings', run: () => go('/settings') },
      { input: '[', modifiers: ['command'], title: 'Back', run: () => router.canGoBack() && router.back() },
    ],
    { priority: -1 },
  );
  return null;
}
