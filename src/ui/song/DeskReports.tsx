import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * What Takes and Tracks tell the song screen about a roomy window's panes, since the screen draws the divider on the
 * inspector's edge (DeskDivider.tsx): whether there's an inspector beside them now (Takes has one only while a take is
 * open), and how tall Tracks' drawer is, where the divider stops.
 */
type Value = { inspectorShown: boolean; setInspectorShown: (shown: boolean) => void; drawerHeight: number; setDrawerHeight: (height: number) => void };
const DeskReportsContext = createContext<Value>({ inspectorShown: false, setInspectorShown: () => {}, drawerHeight: 0, setDrawerHeight: () => {} });

/** The song screen's state for it, given to `DeskReportsProvider`. */
export function useDeskReports(): Value {
  const [inspectorShown, setInspectorShown] = useState(false);
  const [drawerHeight, setDrawerHeight] = useState(0);
  return useMemo(() => ({ inspectorShown, setInspectorShown, drawerHeight, setDrawerHeight }), [inspectorShown, drawerHeight]);
}

export const DeskReportsProvider = DeskReportsContext.Provider;

/** Takes and Tracks say whether the inspector is beside them now; it's false again once the pane goes. */
export function useReportInspectorShown(shown: boolean) {
  const { setInspectorShown } = useContext(DeskReportsContext);
  useEffect(() => {
    setInspectorShown(shown);
    return () => setInspectorShown(false);
  }, [shown, setInspectorShown]);
}

/** The drawer says how tall it is while it's there. */
export function useReportDrawerHeight(height: number) {
  const { setDrawerHeight } = useContext(DeskReportsContext);
  useEffect(() => {
    setDrawerHeight(height);
    return () => setDrawerHeight(0);
  }, [height, setDrawerHeight]);
}
