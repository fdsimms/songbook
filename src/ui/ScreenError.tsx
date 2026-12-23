import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { errorReport } from '../core/failure';
import { Button, Empty } from './kit';
import { space, useColors } from './theme';

/**
 * What a screen that broke while drawing shows, in place of the app closing (in a release build) or a
 * blank window. Wrapped around every screen by the stack (src/app/_layout.tsx), so the screens under it
 * are still there: Try again draws it again, and Open Songs leaves it.
 */
export class ScreenErrorBoundary extends React.Component<{ screen: string; children: React.ReactNode }, { error: unknown; failed: boolean }> {
  state = { error: null as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  retry = () => this.setState({ error: null, failed: false });

  render() {
    return this.state.failed ? <ScreenError screen={this.props.screen} error={this.state.error} onRetry={this.retry} /> : this.props.children;
  }
}

/** The error screen itself. Also the app's last resort (`ErrorBoundary` in src/app/_layout.tsx), so it needs nothing from AppProvider. */
export function ScreenError({ screen, error, onRetry }: { screen: string; error: unknown; onRetry: () => void }) {
  const c = useColors();
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const report = errorReport(error, { screen, version: Constants.expoConfig?.version ?? 'unknown', system: `${Platform.OS} ${String(Platform.Version ?? '')}`.trim() });
    setCopied(await Clipboard.setStringAsync(report).catch(() => false));
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
      <Empty icon="exclamationmark.triangle" fallback="!" title="This screen stopped working" body="Your saved songs are still here. Try again, or go back to Songs.">
        <View style={{ gap: space.sm, alignItems: 'center' }}>
          <Button title="Try again" kind="primary" onPress={onRetry} style={{ minWidth: 200 }} />
          <Button
            title="Open Songs"
            onPress={() => {
              if (router.canDismiss()) router.dismissAll();
              router.replace('/');
              onRetry();
            }}
            style={{ minWidth: 200 }}
          />
          <Button title={copied ? 'Copied' : 'Copy the details'} kind="ghost" onPress={() => void copy()} />
        </View>
      </Empty>
    </ScrollView>
  );
}
