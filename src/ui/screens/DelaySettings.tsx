import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SongAudio } from '../../../modules/song-audio';
import { COLUMN } from '../../core/layout';
import type { OutputKind } from '../../core/types';
import { useApp } from '../../state/AppState';
import { Row, Stepper } from '../kit';
import { HelpGroup } from '../TermHelp';
import { ScreenHeader } from '../ScreenHeader';
import { size, space, tabular, useColors, useContentMax } from '../theme';

export const OUTPUT_LABEL: Record<OutputKind, string> = {
  speaker: 'Speaker',
  wired: 'Wired headphones',
  bluetooth: 'Bluetooth headphones',
  other: 'Other outputs',
};

/** "+5 ms", "0 ms", "-10 ms": a nudge on top of what the phone reports. */
function signedMs(seconds: number): string {
  const n = Math.round(seconds * 1000);
  return `${n > 0 ? '+' : ''}${n} ms`;
}

/** What the phone says sound is going to now, read again each time the screen is shown (headphones may have been plugged in). */
export function useRoute() {
  const [route, setRoute] = useState(() => SongAudio?.route() ?? null);
  useFocusEffect(useCallback(() => setRoute(SongAudio?.route() ?? null), []));
  return route;
}

/**
 * Settings, Recording delay, Adjust by hand: the extra each kind of output adds on top of what the
 * phone reports (`Settings.extraDelay`, src/core/timeline.ts `recordingDelay`), nudged 5 ms at a time.
 * Measuring sets it too, from Settings. This device only.
 */
export function DelaySettingsScreen() {
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const route = useRoute();
  const nudge = (kind: OutputKind, by: number) =>
    void updateSettings((now) => ({ extraDelay: { ...now.extraDelay, [kind]: Math.round((now.extraDelay[kind] + by) * 1000) / 1000 } }));

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Adjust by hand" column={COLUMN.form} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <HelpGroup title="Extra delay" help={{ name: 'Extra delay', text: 'Added to what the phone reports for each output. If new recordings still sound late, add a little; if they sound early, take some away. A single clip can also be moved on the Tracks tab.' }}>
          {(Object.keys(OUTPUT_LABEL) as OutputKind[]).map((kind) => (
            <Row key={kind} title={OUTPUT_LABEL[kind]} subtitle={route?.output === kind ? 'In use now' : undefined}>
              <Text style={{ color: c.inkSoft, fontSize: size.body, ...tabular }}>{signedMs(settings.extraDelay[kind])}</Text>
              <Stepper
                compact
                buttons={[
                  { title: '−5', label: `${OUTPUT_LABEL[kind]}: 5 milliseconds less`, onPress: () => nudge(kind, -0.005) },
                  { title: '+5', label: `${OUTPUT_LABEL[kind]}: 5 milliseconds more`, onPress: () => nudge(kind, 0.005) },
                ]}
              />
            </Row>
          ))}
        </HelpGroup>
      </ScrollView>
    </View>
  );
}
