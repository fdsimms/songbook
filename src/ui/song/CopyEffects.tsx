import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { copyTitle, copyableEffects, effectsCopied } from '../../core/copyEffects';
import type { EffectStep } from '../../core/effectOrder';
import { EFFECT_NAME, effectSummary, type SummaryTimes } from '../../core/trackPanel';
import type { Track, TrackEffects } from '../../core/types';
import { Body, Button, Chips, Icon, tap, pressedRow } from '../kit';
import { radius, size, space, useColors } from '../theme';
import { SubLabel } from './EffectParts';

/**
 * Copy effects from, in a track's panel: pick another track, then which of its effects to copy here
 * with their settings (src/core/copyEffects.ts). One edit, so Undo takes it back.
 */
export function CopyEffects({ track, sources, times, onCopy, onCancel }: { track: Track; sources: Track[]; times: SummaryTimes; onCopy: (effects: TrackEffects, copied: EffectStep[]) => void; onCancel: () => void }) {
  const c = useColors();
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? '');
  const [picked, setPicked] = useState<ReadonlySet<EffectStep>>(new Set());
  const source = sources.find((t) => t.id === sourceId) ?? sources[0];
  if (!source) return null;
  const all = copyableEffects(source);
  // Against what the source has now, so an effect switched off there meanwhile isn't copied.
  const keys = all.filter((k) => picked.has(k));
  const toggle = (k: EffectStep) => {
    tap();
    const next = new Set(picked);
    if (!next.delete(k)) next.add(k);
    setPicked(next);
  };
  return (
    <View style={{ gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <SubLabel>Copy effects from</SubLabel>
      <Chips
        options={sources.map((t) => ({ value: t.id, title: t.name }))}
        value={source.id}
        onPick={(id) => {
          setSourceId(id);
          setPicked(new Set());
        }}
        label={(title) => `Copy effects from ${title}`}
        wrap
      />
      <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.bg }}>
        {all.map((k, i) => {
          const on = picked.has(k);
          return (
            <Pressable
              key={k}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={EFFECT_NAME[k]}
              onPress={() => toggle(k)}
              style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: space.md, paddingVertical: space.xs, flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: i < all.length - 1 ? 1 : 0, borderBottomColor: c.border, backgroundColor: pressedRow(c, pressed) })}
            >
              <View style={{ flex: 1, gap: space.xxs }}>
                <Text style={{ color: c.ink, fontSize: size.body }}>{EFFECT_NAME[k]}</Text>
                <Text style={{ color: c.inkSoft, fontSize: size.small }}>{effectSummary(source, k, times)}</Text>
              </View>
              <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkFaint} size={24} fallback={on ? '●' : '○'} />
            </Pressable>
          );
        })}
      </View>
      {all.length > 1 && keys.length < all.length ? <Button title="Pick all" kind="ghost" small onPress={() => setPicked(new Set(all))} style={{ alignSelf: 'flex-start' }} /> : null}
      <Body soft>If {track.name} already has one of these, its settings are replaced. Undo takes it back.</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title={copyTitle(keys)} kind="primary" disabled={keys.length === 0} onPress={() => onCopy(effectsCopied(track, source, keys), keys)} />
        <Button title="Cancel" kind="ghost" onPress={onCancel} />
      </View>
    </View>
  );
}
