import React from 'react';
import { Segmented } from '../kit';

/** Which level the panel under a selected clip is showing: the clip's own controls, or its track's. */
export type PanelScope = 'clip' | 'track';

/**
 * The switch at the top of the panel for a selected clip. A clip always lives on one track, so its panel
 * and the track's are one panel with two levels: "This clip" (volume, position, tightening) and "Whole
 * track" (everything the track's lane does to all its clips).
 */
export function ScopeSwitch({ scope, onChange }: { scope: PanelScope; onChange: (scope: PanelScope) => void }) {
  return (
    <Segmented
      options={[
        { value: 'clip', label: 'This clip' },
        { value: 'track', label: 'Whole track' },
      ]}
      value={scope}
      onChange={onChange}
    />
  );
}
