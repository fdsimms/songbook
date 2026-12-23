import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Button, Empty } from '../kit';
import { ScreenHeader } from '../ScreenHeader';

/** What a link to no screen opens (an old link, a mistyped one), in place of Expo Router's own page, which lists every route. */
export function NotFound() {
  const router = useRouter();
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Not found" />
      <Empty icon="questionmark.folder" fallback="?" title="This link doesn't open anything" body="It may be from another version of Tinpan, or part of it is missing.">
        <Button title="Open your songs" kind="primary" onPress={() => router.replace('/')} />
      </Empty>
    </View>
  );
}
