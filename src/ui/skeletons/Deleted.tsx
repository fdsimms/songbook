import React from 'react';
import { View } from 'react-native';
import { DELETED_WAIT } from '../../core/deleted';
import { Button, Group } from '../kit';
import { GhostText, Skeleton } from '../Skeleton';
import { size, space } from '../theme';

/** Recently Deleted (src/ui/screens/Deleted.tsx) while its folder is read: songs, as its rows lay them out. */
export function DeletedSkeleton() {
  return (
    <Skeleton label="Loading Recently Deleted">
      <Group title="Songs" footer={DELETED_WAIT}>
        {['Paper boats', 'Marigold', 'Late train home'].map((title) => (
          <View key={title} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 52 }}>
            <View style={{ flex: 1 }}>
              <GhostText style={{ fontSize: size.body }}>{title}</GhostText>
            </View>
            <Button title="Bring back" icon="arrow.uturn.backward" disabled onPress={() => undefined} />
          </View>
        ))}
      </Group>
    </Skeleton>
  );
}
