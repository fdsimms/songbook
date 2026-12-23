import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React from 'react';
import { Text } from 'react-native';
import { Group, Row } from './kit';
import { size, tabular, useColors } from './theme';

/** The last group in Settings: the version, and whose work the app is made with. */
export function AboutGroup() {
  const c = useColors();
  const router = useRouter();
  return (
    <Group title="About">
      <Row title="Version">
        <Text selectable style={{ color: c.inkSoft, fontSize: size.body, ...tabular }}>
          {Constants.expoConfig?.version ?? 'Unknown'}
        </Text>
      </Row>
      <Row title="Licenses" onPress={() => router.push('/licenses')} />
    </Group>
  );
}
