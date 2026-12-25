import React from 'react';
import { View } from 'react-native';
import type { DeletedScrap } from '../core/scrapTrash';
import { Button } from './kit';
import { ScrapView } from './ScrapView';
import { space } from './theme';

/** A scrap in Recently Deleted: what it says in Scraps, with Bring back beside it as a deleted song has. */
export function DeletedScrapRow({ scrap, now, busy, onRestore }: { scrap: DeletedScrap; now: Date; /** It's being brought back. */ busy: boolean; onRestore: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md }}>
      <ScrapView scrap={scrap} now={now} lines={3} />
      <Button title="Bring back" icon="arrow.uturn.backward" busy={busy} onPress={onRestore} />
    </View>
  );
}
