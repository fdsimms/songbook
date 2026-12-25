import { useEffect, useRef, useState, type RefObject } from 'react';
import { findNodeHandle, type HostInstance } from 'react-native';
import { Hover } from '../../modules/hover';

/**
 * Whether a trackpad or mouse pointer is over a control, for the hover look (iPad with a pointer, the Mac,
 * the web preview). Spread `props` onto the `Pressable`, and give it `cursor: 'pointer'` in its style: that
 * is iOS's own lift and highlight, which needs no state. `hovered` is for the part iOS doesn't do, the
 * darker fill (`Colors.hover`, `hoverWash`).
 *
 * React Native's iOS views send no hover events, so on the phone the pointer is heard through
 * modules/hover (one recognizer per watched view); on the web `onHoverIn` and `onHoverOut` do it. A
 * finger never hovers, so a phone is unchanged.
 */
const watching = new Map<number, (hovered: boolean) => void>();
let listening = false;

function listen() {
  if (listening || !Hover) return;
  listening = true;
  Hover.addListener('onHover', ({ tag, hovered }) => watching.get(tag)?.(hovered));
}

export function useHover() {
  const ref = useRef<HostInstance>(null);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const native = Hover;
    if (!native) return;
    const tag = ref.current ? findNodeHandle(ref.current) : null;
    if (tag == null) return;
    listen();
    watching.set(tag, setHovered);
    native.watch(tag);
    return () => {
      watching.delete(tag);
      native.unwatch(tag);
    };
  }, []);

  return {
    hovered,
    props: {
      ref,
      onHoverIn: () => setHovered(true),
      onHoverOut: () => setHovered(false),
    },
  };
}

/** Makes the Mac's and an iPad's pointer the resize pointer over a view (React Native's `cursor` only reaches the web), for an edge that's dragged sideways. */
export function useResizePointer(ref: RefObject<HostInstance | null>) {
  useEffect(() => {
    // Checked before findNodeHandle, which throws on the web, where there's no Hover module.
    if (!Hover?.resizeCursor) return;
    const tag = ref.current ? findNodeHandle(ref.current) : null;
    if (tag == null) return;
    Hover.resizeCursor(tag);
    return () => Hover?.removeResizeCursor?.(tag);
  }, [ref]);
}
