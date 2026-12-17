import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { carriedScroll } from '../../core/perform';
import { PerformScreen } from '../../ui/screens/Perform';

export default function PerformRoute() {
  const { id, setlist, index, speed } = useLocalSearchParams<{ id: string; setlist?: string; index?: string; speed?: string }>();
  const at = index === undefined ? undefined : Number(index);
  return <PerformScreen key={`${id}:${index ?? ''}`} id={id} setlistId={setlist} index={at !== undefined && Number.isInteger(at) ? at : undefined} startSpeed={carriedScroll(speed)} />;
}
