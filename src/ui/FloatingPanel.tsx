import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { PanResponder, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { fitPanel, movePanel, resizePanel, startPanel, type PanelArea, type PanelRect } from '../core/floatingPanel';
import { COLUMN } from '../core/layout';
import { useApp } from '../state/AppState';
import { HeldScrollView, ScrollHoldContext, useHoldFlag, type ScrollHolds } from './song/ScrollHold';
import { radius, shadow, size, SongColorContext, space, useColors, useContentMax, useRoomy } from './theme';
import { SheetModal } from './SheetModal';

/**
 * A sheet that floats in a roomy window (an iPad, a Mac window) instead of covering the screen. Drag its
 * header to move it, drag the corner to resize it; where it was left is kept for this device
 * (`Settings.panels`). The song behind it isn't dimmed or blocked, so a take can be played, a track muted or
 * the song scrolled while it's open. On a phone, or outside a screen that has a `PanelLayer`, it is the usual
 * page sheet, drawn the same way.
 *
 * A native sheet can't be moved, and a `Modal` takes every touch, so the panel is drawn by a `PanelLayer`
 * placed over the screen. `PanelSheet` hands that layer what to draw, in the same render that makes it, and the
 * layer sits inside the screen's own contexts (the song's color, its undo), which is why it is not at the root.
 */

interface Entry {
  id: string;
  node: ReactElement;
}

/** The panels that are open, which a `PanelLayer` draws. A new array each change, so `useSyncExternalStore` sees it. */
class PanelStore {
  private entries: Entry[] = [];
  private listeners = new Set<() => void>();
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.entries;
  set(id: string, node: ReactElement) {
    const at = this.entries.findIndex((e) => e.id === id);
    this.entries = at < 0 ? [...this.entries, { id, node }] : this.entries.map((e, i) => (i === at ? { id, node } : e));
    this.emit();
  }
  remove(id: string) {
    if (!this.entries.some((e) => e.id === id)) return;
    this.entries = this.entries.filter((e) => e.id !== id);
    this.emit();
  }
  private emit() {
    this.listeners.forEach((fn) => fn());
  }
}

const StoreContext = createContext<PanelStore | null>(null);
const AreaContext = createContext<PanelArea>({ width: 0, height: 0 });

/** Wraps a screen that can float panels: put a `PanelLayer` last inside it, over everything else. */
export function PanelsProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => new PanelStore(), []);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

/** Draws the open panels over the screen it's in, and lets every touch outside them through. */
export function PanelLayer() {
  const store = useContext(StoreContext);
  const entries = useSyncExternalStore(store ? store.subscribe : noSubscribe, store ? store.snapshot : noEntries, store ? store.snapshot : noEntries);
  const [area, setArea] = useState<PanelArea>({ width: 0, height: 0 });
  const measure = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setArea((a) => (a.width === width && a.height === height ? a : { width, height }));
  };
  return (
    <View pointerEvents="box-none" onLayout={measure} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
      <AreaContext.Provider value={area}>{area.width > 0 ? entries.map((e) => e.node) : null}</AreaContext.Provider>
    </View>
  );
}

const noSubscribe = () => () => undefined;
const NONE: Entry[] = [];
const noEntries = () => NONE;

/**
 * The sheet: `header` is its `SheetHeader`, which is the panel's handle; `children` is what
 * scrolls under it. `id` names the panel for remembering where it was left; `size` is how big it opens the first time.
 */
export function PanelSheet({
  id,
  open,
  onClose,
  size,
  header,
  children,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  size: PanelArea;
  header: ReactNode;
  children: ReactNode;
}) {
  const store = useContext(StoreContext);
  const roomy = useRoomy();
  const floating = roomy && store !== null;
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  // The panel is drawn in the layer, outside the track's settings it was opened from (TrackAccent.tsx), and keeps their color.
  const tint = useContext(SongColorContext);

  const node = floating ? (
    <SongColorContext.Provider key={id} value={tint}>
      <PanelFrame id={id} size={size} header={header}>
        {children}
      </PanelFrame>
    </SongColorContext.Provider>
  ) : null;
  // Handed over in the same render that made it, so the panel never shows a step behind (the playhead moves in it).
  useLayoutEffect(() => {
    if (!store || !floating) return;
    if (open && node) store.set(id, node);
    else store.remove(id);
  });
  useLayoutEffect(() => () => store?.remove(id), [store, id]);

  if (floating) return null;
  return (
    <SheetModal visible={open} onClose={onClose}>
      {header}
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SheetModal>
  );
}

/** The corner's hit area, large enough for a finger. */
const CORNER = 44;

function PanelFrame({ id, size, header, children }: { id: string; size: PanelArea; header: ReactNode; children: ReactNode }) {
  const c = useColors();
  const area = useContext(AreaContext);
  const { settings, updateSettings } = useApp();
  const [rect, setRect] = useState<PanelRect>(() => fitPanel(settings.panels[id] ?? startPanel(area, size), area));
  // What the gestures read: the latest rect and area, without remaking the responders on each move.
  const live = useRef({ rect, area });
  live.current = { rect, area };
  const from = useRef<PanelRect>(rect);
  // A drag inside the panel (the Perform pad) holds the panel's own scroll still, as a track panel's does.
  const held = useHoldFlag();
  const holds = useMemo<ScrollHolds>(() => ({ down: (h) => held.set(h), across: () => undefined }), [held]);

  // The window changed (turned, or a Stage Manager resize): keep the panel inside it.
  useEffect(() => {
    setRect((r) => fitPanel(r, area));
  }, [area.width, area.height]);

  const keep = (r: PanelRect) => void updateSettings((s) => ({ panels: { ...s.panels, [id]: r } }));

  const drag = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          from.current = live.current.rect;
        },
        onPanResponderMove: (_e, g) => setRect(movePanel(from.current, g.dx, g.dy, live.current.area)),
        onPanResponderRelease: (_e, g) => keep(movePanel(from.current, g.dx, g.dy, live.current.area)),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  );
  const resize = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          from.current = live.current.rect;
        },
        onPanResponderMove: (_e, g) => setRect(resizePanel(from.current, g.dx, g.dy, live.current.area)),
        onPanResponderRelease: (_e, g) => keep(resizePanel(from.current, g.dx, g.dy, live.current.area)),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  );

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        borderRadius: radius.lg,
        backgroundColor: c.bg,
        ...shadow.float,
      }}
    >
      <View style={{ flex: 1, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: c.border, backgroundColor: c.bg }}>
        <View {...drag.panHandlers} accessibilityLabel="Move panel" style={{ paddingTop: space.md, backgroundColor: c.bg }}>
          <View pointerEvents="none" style={{ position: 'absolute', top: space.sm, alignSelf: 'center', width: 44, height: 5, borderRadius: radius.xxs, backgroundColor: c.inkFaint }} />
          {header}
        </View>
        <ScrollHoldContext.Provider value={holds}>
          <HeldScrollView flag={held} style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.lg }} keyboardShouldPersistTaps="handled">
            {children}
          </HeldScrollView>
        </ScrollHoldContext.Provider>
        <View {...resize.panHandlers} accessibilityLabel="Resize panel" style={{ position: 'absolute', right: 0, bottom: 0, width: CORNER, height: CORNER }}>
          <Svg width={CORNER} height={CORNER} viewBox="0 0 44 44" pointerEvents="none">
            <Path d="M38 20 L20 38 M38 30 L30 38" stroke={c.inkFaint} strokeWidth={3} strokeLinecap="round" fill="none" />
          </Svg>
        </View>
      </View>
    </View>
  );
}
