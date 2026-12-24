import { useMemo } from 'react';
import { isFlat, numberOf } from '../../core/earStairs';
import { numberColors, paleBlock, useColors, useIsDark } from '../theme';

/** A step's or a chord's colors in ear training, the same on every tab: by its number, 1 to 7 (`numberColors`). */
export interface NumberLook {
  /** Filled, with `onTrack` on it. */
  bright: string;
  /** The faint version, with `ink` or `inkSoft` on it. */
  pale: string;
  /** A flat's outline. */
  line: string;
  flat: boolean;
}

export function useNumberLook(): (label: string) => NumberLook {
  const c = useColors();
  const dark = useIsDark();
  return useMemo(
    () => (label) => {
      const i = numberOf(label) - 1;
      const bright = numberColors.block[i];
      return { bright, pale: paleBlock(bright, c, dark), line: (dark ? numberColors.line.dark : numberColors.line.light)[i], flat: isFlat(label) };
    },
    [c, dark],
  );
}
