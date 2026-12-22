import React from 'react';
import type { ScrapKind } from '../core/scraps';
import { Segmented } from './kit';

/** All, Lyrics or Music, above the tags in the rummage bin and the lyrics' Scraps panel. What counts as which is `isOfKind`. */
export function ScrapKindFilter({ value, onChange }: { value: ScrapKind; onChange: (kind: ScrapKind) => void }) {
  return (
    <Segmented
      options={[
        { value: 'all', label: 'All' },
        { value: 'lyrics', label: 'Lyrics' },
        { value: 'music', label: 'Music' },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
