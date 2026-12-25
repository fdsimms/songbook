import type { SFSymbol } from 'expo-symbols';
import type { LookUpName, ToolName } from '../../core/slash';
import { trackColors } from '../theme';

/** Each writing tool's name, its picture and its color, which its own parts are drawn in too. */
export const TOOL_LOOK: Record<ToolName, { title: string; icon: SFSymbol; fallback: string; color: string }> = {
  shape: { title: 'Shape', icon: 'square.grid.3x1.below.line.grid.1x2', fallback: '▂', color: trackColors.block[4] },
  sounds: { title: 'Sounds', icon: 'waveform', fallback: '∿', color: trackColors.block[1] },
  deal: { title: 'Deal', icon: 'rectangle.stack', fallback: '▤', color: trackColors.block[0] },
  cut: { title: 'Cut up', icon: 'scissors', fallback: '✂', color: trackColors.block[2] },
  timer: { title: 'Timer', icon: 'timer', fallback: '◷', color: trackColors.block[3] },
};

/** What "/" looks up (src/core/slash.ts), as Tools names them. */
export const LOOK_UPS: { name: LookUpName; title: string }[] = [
  { name: 'rhymes', title: 'Rhymes' },
  { name: 'count', title: 'Syllables' },
  { name: 'scheme', title: 'Rhyme scheme' },
  { name: 'stress', title: 'Stress' },
  { name: 'used', title: 'Used in songs' },
  { name: 'note', title: 'Note' },
];
