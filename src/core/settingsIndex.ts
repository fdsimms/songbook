/**
 * Every row of the Settings screen (src/ui/screens/Settings.tsx and src/ui/RecordingGroup.tsx), for
 * Spotlight (src/core/spotlight.ts) to find by its words and by the words someone might use for it
 * instead ("latency" for the recording delay). `tests/settingsIndex.test.ts` reads both screens and
 * fails when a row is added, renamed or taken out without its entry here changing too.
 */

/** A setting simple enough to change from its search result: a switch, or light and dark. */
export type SettingControl = 'theme' | 'metronome' | 'monitor' | 'appleMusic';

export interface SettingsEntry {
  id: string;
  /** What the result says. */
  title: string;
  /** The row's words on the screen, when they aren't the title (a button's "Measure"). */
  shown?: string;
  /** The Settings group it's in, shown under the result and where Settings scrolls to; null for the last, untitled group. */
  group: string | null;
  /** Other words someone might search for it with. */
  keywords: string[];
  /** A screen of its own the row opens (Font and text size); opened straight away rather than Settings. */
  route?: string;
  control?: SettingControl;
}

const DELAY_KEYWORDS = ['delay', 'latency', 'late', 'early', 'line up', 'lining up', 'ms', 'milliseconds', 'offset', 'compensation', 'round trip'];

export const SETTINGS_INDEX: readonly SettingsEntry[] = [
  { id: 'theme', title: 'Light or dark', group: 'Appearance', keywords: ['dark mode', 'light mode', 'theme', 'night', 'automatic'], control: 'theme' },
  { id: 'font', title: 'Font and text size', group: 'Appearance', keywords: ['typeface', 'text', 'bigger', 'larger', 'smaller', 'handwriting'], route: '/font' },
  { id: 'icloud', title: 'Keep songs in iCloud Drive', group: 'Where songs are kept', keywords: ['icloud', 'sync', 'mac', 'files', 'finder', 'storage', 'backup', 'device'] },
  { id: 'metronome', title: 'Click while playing and recording', group: 'Metronome', keywords: ['metronome', 'click', 'click track', 'beat', 'tempo'], control: 'metronome' },
  { id: 'countIn', title: 'Count-in before recording', group: 'Metronome', keywords: ['count in', 'countin', 'pre-roll', 'preroll', 'bars', 'click'] },
  { id: 'clickVolume', title: 'Click volume', group: 'Metronome', keywords: ['metronome', 'loud', 'quiet', 'louder', 'quieter'] },
  { id: 'microphone', title: 'Microphone', group: 'Recording', keywords: ['mic', 'input', 'usb', 'interface', 'headset'] },
  { id: 'stereo', title: 'Record in stereo', group: 'Recording', keywords: ['mono', 'room', 'instrument'] },
  { id: 'rawInput', title: "Record without the phone's sound processing", group: 'Recording', keywords: ['processing', 'voice processing', 'agc', 'measurement mode', 'raw', 'studio'] },
  { id: 'inputLevel', title: 'Input level', group: 'Recording', keywords: ['gain', 'microphone', 'mic', 'loud', 'quiet'] },
  { id: 'monitor', title: 'Hear the microphone in headphones while recording', group: 'Hearing yourself', keywords: ['monitor', 'monitoring', 'input monitoring', 'direct monitoring', 'hear yourself'], control: 'monitor' },
  { id: 'output', title: 'Sound is going to', group: 'Lining up new recordings', keywords: ['output', 'speaker', 'headphones', ...DELAY_KEYWORDS] },
  { id: 'measure', title: 'Measure the recording delay', shown: 'Measure', group: 'Lining up new recordings', keywords: DELAY_KEYWORDS },
  { id: 'speaker', title: 'Speaker', group: 'Lining up new recordings', keywords: DELAY_KEYWORDS },
  { id: 'wired', title: 'Wired headphones', group: 'Lining up new recordings', keywords: DELAY_KEYWORDS },
  { id: 'bluetooth', title: 'Bluetooth headphones', group: 'Lining up new recordings', keywords: ['airpods', ...DELAY_KEYWORDS] },
  { id: 'otherOutput', title: 'Other outputs', group: 'Lining up new recordings', keywords: ['airplay', 'speakers', ...DELAY_KEYWORDS] },
  { id: 'appleMusic', title: 'Find and play originals on Apple Music', group: 'Apple Music', keywords: ['cover', 'covers', 'original', 'search'], control: 'appleMusic' },
  { id: 'walkthrough', title: 'How Tinpan works', group: null, keywords: ['help', 'tour', 'walkthrough', 'guide', 'start'], route: '/walkthrough' },
  { id: 'deleted', title: 'Recently Deleted', group: null, keywords: ['trash', 'bin', 'restore', 'undelete', 'deleted'], route: '/deleted' },
];
