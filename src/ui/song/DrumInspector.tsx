import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Whether the inspector holds a Drums track's beats, which want it wider (`deskPanes`, `DRUMS_INSPECTOR_USUAL`). The song
 * screen sets the inspector's width, and Tracks knows what's selected: Tracks reports it here (`useReportDrumInspector`).
 * And whether there's an inspector on screen at all: Takes has one only while a take is open, and the song screen puts
 * the divider on its edge (`useReportInspectorShown`).
 */
type Value = { drums: boolean; setDrums: (drums: boolean) => void; shown: boolean; setShown: (shown: boolean) => void };
const DrumInspectorContext = createContext<Value>({ drums: false, setDrums: () => {}, shown: false, setShown: () => {} });

/** The song screen's state for it, given to `DrumInspectorProvider`. */
export function useDrumInspectorState(): Value {
  const [drums, setDrums] = useState(false);
  const [shown, setShown] = useState(false);
  return useMemo(() => ({ drums, setDrums, shown, setShown }), [drums, shown]);
}

export const DrumInspectorProvider = DrumInspectorContext.Provider;

/** Whether the inspector is showing a Drums track's beats. */
export function useDrumInspector(): boolean {
  return useContext(DrumInspectorContext).drums;
}

/** Tracks says whether a Drums track's beats are in the inspector; it's false again once Tracks goes. */
export function useReportDrumInspector(drums: boolean) {
  const { setDrums } = useContext(DrumInspectorContext);
  useEffect(() => {
    setDrums(drums);
    return () => setDrums(false);
  }, [drums, setDrums]);
}

/** Takes and Tracks say whether the inspector is beside them now; it's false again once the pane goes. */
export function useReportInspectorShown(shown: boolean) {
  const { setShown } = useContext(DrumInspectorContext);
  useEffect(() => {
    setShown(shown);
    return () => setShown(false);
  }, [shown, setShown]);
}
