/**
 * Every row of the Settings screen and of the screens its rows open, for Spotlight (src/core/spotlight.ts)
 * to find by its words and by the words someone might use for it instead ("latency" for the recording
 * delay). `tests/settingsIndex.test.ts` reads those screens and fails when a row is added, renamed or
 * taken out without its entry here changing too.
 */

/** A setting simple enough to change from its search result: a switch, or light and dark. */
export type SettingControl = 'theme' | 'metronome' | 'monitor' | 'songOut' | 'listen' | 'appleMusic' | 'findPlugins';

export interface SettingsEntry {
  id: string;
  /** What the result says. */
  title: string;
  /** The row's words on the screen, when they aren't the title (a button's "Measure"). */
  shown?: string;
  /** The Settings group it's in (or whose row opens its screen), shown under the result and where Settings scrolls to; null for the last, untitled group. */
  group: string | null;
  /** Other words someone might search for it with. */
  keywords: string[];
  /** The screen of its own the row is on or opens (Microphone, Font and text size); opened straight away rather than Settings. */
  route?: string;
  control?: SettingControl;
}

const SHARE_KEYWORDS = ['share', 'export', 'bounce', 'mixdown'];

const DELAY_KEYWORDS = ['delay', 'latency', 'late', 'early', 'line up', 'lining up', 'ms', 'milliseconds', 'offset', 'compensation', 'round trip'];

export const SETTINGS_INDEX: readonly SettingsEntry[] = [
  { id: 'microphone', title: 'Microphone', group: 'Recording', keywords: ['mic', 'input', 'usb', 'interface', 'headset'], route: '/microphone' },
  { id: 'stereo', title: 'Record in stereo', group: 'Recording', keywords: ['mono', 'room', 'instrument', 'microphone'], route: '/microphone' },
  { id: 'inputs', title: 'Inputs of an audio interface', shown: 'inputs', group: 'Recording', keywords: ['interface', 'multitrack', 'channels', 'stereo pair', 'mono', 'usb', 'arm'], route: '/microphone' },
  { id: 'inputLevel', title: 'Input level', group: 'Recording', keywords: ['gain', 'microphone', 'mic', 'loud', 'quiet'] },
  { id: 'rawInput', title: "Phone's voice processing", group: 'Recording', keywords: ['processing', 'voice processing', 'agc', 'measurement mode', 'raw', 'studio'] },
  { id: 'monitor', title: 'Hear yourself while recording', group: 'Recording', keywords: ['monitor', 'monitoring', 'input monitoring', 'direct monitoring', 'headphones'], control: 'monitor' },
  { id: 'songOut', title: 'Take the song out of speaker recordings', group: 'Recording', keywords: ['bleed', 'spill', 'leak', 'echo', 'no headphones', 'speaker', 'microphone'], control: 'songOut' },
  { id: 'listen', title: 'Listen while the song plays', group: 'Recording', keywords: ['keep', 'just played', 'capture', 'without recording', 'forgot to record', 'play along', 'jam', 'orange dot', 'microphone'], control: 'listen' },
  { id: 'measure', title: 'Measure the recording delay', shown: 'Measure', group: 'Recording delay', keywords: DELAY_KEYWORDS },
  { id: 'adjustDelay', title: 'Adjust by hand', group: 'Recording delay', keywords: ['nudge', ...DELAY_KEYWORDS], route: '/delay' },
  { id: 'speaker', title: 'Speaker', group: 'Recording delay', keywords: DELAY_KEYWORDS, route: '/delay' },
  { id: 'wired', title: 'Wired headphones', group: 'Recording delay', keywords: DELAY_KEYWORDS, route: '/delay' },
  { id: 'usb', title: 'USB audio interface', group: 'Recording delay', keywords: ['interface', 'usb', 'line out', 'dac', ...DELAY_KEYWORDS], route: '/delay' },
  { id: 'bluetooth', title: 'Bluetooth headphones', group: 'Recording delay', keywords: ['airpods', ...DELAY_KEYWORDS], route: '/delay' },
  { id: 'airplay', title: 'AirPlay', group: 'Recording delay', keywords: ['airplay', 'speakers', 'apple tv', 'homepod', ...DELAY_KEYWORDS], route: '/delay' },
  { id: 'otherOutput', title: 'Other outputs', group: 'Recording delay', keywords: ['speakers', ...DELAY_KEYWORDS], route: '/delay' },
  { id: 'metronome', title: 'Click while playing and recording', group: 'Metronome', keywords: ['metronome', 'click', 'click track', 'beat', 'tempo'], control: 'metronome' },
  { id: 'countIn', title: 'Count-in', group: 'Metronome', keywords: ['count in', 'countin', 'pre-roll', 'preroll', 'bars', 'click'] },
  { id: 'clickVolume', title: 'Click volume', group: 'Metronome', keywords: ['metronome', 'loud', 'quiet', 'louder', 'quieter'] },
  { id: 'mixLoudness', title: 'Mix loudness', group: 'Sharing', keywords: SHARE_KEYWORDS.concat(['loudness', 'lufs', 'streaming', 'loud', 'limiter', 'master', 'mastering']) },
  { id: 'mixFile', title: 'Mix file', group: 'Sharing', keywords: SHARE_KEYWORDS.concat(['wav', 'aac', 'alac', 'lossless', 'format', '24-bit', 'bit depth', 'file']) },
  { id: 'trackFiles', title: 'Track files', group: 'Sharing', keywords: SHARE_KEYWORDS.concat(['stems', 'stem', 'multitrack', 'dry', 'tracks']) },
  { id: 'matchLoudness', title: 'Match loudness', group: 'Sharing', keywords: ['streaming', 'volume', 'loudness', 'lufs', 'playback', 'listen'] },
  { id: 'icloud', title: 'Keep songs in iCloud Drive', group: 'Songs', keywords: ['icloud', 'sync', 'mac', 'files', 'finder', 'storage', 'backup', 'device'] },
  { id: 'deleted', title: 'Recently Deleted', group: 'Songs', keywords: ['trash', 'bin', 'restore', 'undelete', 'deleted', 'scrap'], route: '/deleted' },
  { id: 'appleMusic', title: 'Find and play originals', group: 'Apple Music', keywords: ['cover', 'covers', 'original', 'search', 'apple music'], control: 'appleMusic' },
  { id: 'findPlugins', title: 'Show App Store pages', group: 'Find plugins', keywords: ['plugin', 'plugins', 'amp', 'amp sim', 'reverb', 'audio unit', 'app store', 'effects', 'find'], control: 'findPlugins' },
  { id: 'shakeToUndo', title: 'Shake to undo', group: 'Undo', keywords: ['undo', 'redo', 'shake', 'gesture', 'motion', 'take back'] },
  { id: 'markBackUp', title: 'Mark this far before the tap', group: 'Marks', keywords: ['mark', 'marks', 'flag', 'moment', 'recording', 'earlier', 'before', 'delay'] },
  { id: 'scrubToHear', title: 'Scrub to hear', group: 'Scrubbing', keywords: ['scrub', 'ruler', 'drag', 'playhead', 'listen', 'hear', 'find', 'tape', 'seek'] },
  { id: 'tapToUndo', title: 'Tap to undo', group: 'Undo', keywords: ['undo', 'redo', 'tap', 'two fingers', 'three fingers', 'gesture', 'touch', 'take back'] },
  { id: 'theme', title: 'Light or dark', group: 'Appearance', keywords: ['dark mode', 'light mode', 'theme', 'night', 'automatic'], control: 'theme' },
  { id: 'font', title: 'Font and text size', group: 'Appearance', keywords: ['typeface', 'text', 'bigger', 'larger', 'smaller', 'handwriting'], route: '/font' },
  { id: 'randomFont', title: 'Random font', group: 'Appearance', keywords: ['typeface', 'font', 'shuffle', 'different'], route: '/font' },
  { id: 'lyricsFont', title: 'Lyrics font', group: 'Appearance', keywords: ['typeface', 'chord sheet', 'font'], route: '/lyrics-font' },
  { id: 'walkthrough', title: 'How Tinpan works', group: null, keywords: ['help', 'tour', 'walkthrough', 'guide', 'start'], route: '/walkthrough' },
  { id: 'licenses', title: 'Licenses', group: 'About', keywords: ['about', 'credits', 'copyright', 'legal', 'fonts', 'open source'], route: '/licenses' },
  { id: 'version', title: 'Version', group: 'About', keywords: ['about', 'app', 'number', 'update'] },
];
