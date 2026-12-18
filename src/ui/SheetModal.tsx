import type { ReactNode } from 'react';
import { Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { useKeyCommands } from '../state/keyCommands';
import { radius, space, useColors, useRoomy } from './theme';

/** The card's largest size in a roomy window: wide enough for a form, short enough to leave the backdrop to click. */
const CARD = { width: 680, height: 900 };

/**
 * A sheet over the screen. On a phone it is iOS's page sheet, which swipes down to close. In a roomy window (a Mac,
 * an iPad) iOS's page sheet ignores a click outside it, so it is a centered card over a dimmed backdrop instead,
 * and a click on the backdrop closes it, the same as Done. Escape closes it too, with a keyboard.
 */
export function SheetModal({ visible, onClose, onDismiss, children }: { visible: boolean; onClose: () => void; onDismiss?: () => void; children: ReactNode }) {
  const c = useColors();
  const roomy = useRoomy();
  const window = useWindowDimensions();
  useKeyCommands([{ input: 'escape', title: 'Close', run: onClose }], { priority: 10, active: visible });
  if (!roomy) {
    return (
      <Modal visible={visible} presentationStyle="pageSheet" animationType="slide" onRequestClose={onClose} onDismiss={onDismiss}>
        {children}
      </Modal>
    );
  }
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismiss}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.scrim }} />
        <View
          style={{
            width: Math.min(CARD.width, window.width - space.xl * 2),
            height: Math.min(CARD.height, window.height - space.xl * 2),
            backgroundColor: c.bg,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: c.border,
            overflow: 'hidden',
          }}
        >
          {children}
        </View>
      </View>
    </Modal>
  );
}
