import React from 'react';
import { Text, View } from 'react-native';
import { playingLine } from '../../core/beatParts';
import { barsOf } from '../../core/drums';
import { Button, IconButton, Segmented } from '../kit';
import { TitleMenu } from '../MenuPill';
import { MoreMenu } from '../MoreMenu';
import type { MenuItem } from '../menu';
import { size, space, useColors, weight } from '../theme';
import { BarPills, BeatStage, BeatStatus, beatSettings, SongBars, soundsToAdd, SwingKnob } from './BeatParts';
import { useDrumKit } from './DrumSound';
import { OpensInView } from './PanelView';
import { useBeat, type BeatProps } from './useBeat';

/** A pad's height, two across. */
const PAD_H = 88;

/**
 * A Drums track's beat on a phone (useBeat.ts), under the timeline and above the track's other settings: which part's
 * beat and what plays it at the top, then half a bar of big squares, or pads to tap it in on. Its fill and its other
 * bars have a row of their own once any beat of the track has one, so the squares stay put as the song goes from part
 * to part; until then More adds them. A wide window has it in its drawer (BeatTab.tsx).
 */
export function BeatPanel({ onClose, ...props }: BeatProps & { onClose: () => void }) {
  const c = useColors();
  const b = useBeat(props);
  const kit = useDrumKit(props);
  const manyBars = Object.values(b.drums.beats).some((beat) => !!beat.fill || barsOf(beat).length > 1);
  const parts: MenuItem[] = b.parts.map((p) => ({ title: p.title, checked: p.key === b.shownPart.key, onPress: () => b.pickPart(p.key) }));
  const title = b.part === 'fill' ? b.shownPart.title.replace(/beat/i, (w) => (w === 'Beat' ? 'Fill' : 'fill')) : b.shownPart.title;
  const more: MenuItem[] = [
    { title: b.loop.title, icon: 'repeat', checked: b.loop.on, disabled: b.loop.disabled, onPress: b.loop.toggle },
    { title: b.solo.title, icon: 'headphones', checked: b.solo.on, onPress: b.solo.toggle },
    ...(manyBars
      ? []
      : [
          { title: 'Add a bar', icon: 'plus' as const, group: true, disabled: b.disabled, onPress: b.addBar },
          { title: 'Add a fill for the last bar', icon: 'plus' as const, disabled: b.disabled, onPress: () => {
            b.addFill();
            b.pickFill();
          } },
        ]),
    ...b.actions,
  ];
  const toAdd = soundsToAdd(b);
  const settings = beatSettings(b);
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <View style={{ flexShrink: 1 }}>
              {parts.length > 1 ? (
                <TitleMenu text={title} label={`${title}. Pick another part's beat.`} title="Beats" items={parts} />
              ) : (
                <Text numberOfLines={1} accessibilityRole="header" style={{ color: c.ink, fontSize: size.lead, fontWeight: weight.semibold, minHeight: 28 }}>{title}</Text>
              )}
            </View>
            {b.help.button}
          </View>
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.caption }}>{b.head ? playingLine(b.head, b.song) : b.shownPart.bars}</Text>
        </View>
        {kit.pill}
        <IconButton icon="xmark" label="Close" color={c.ink} background={c.fill} diameter={36} fallback="×" onPress={onClose} />
      </View>
      {b.help.panel}
      {kit.more}
      <Segmented
        options={[
          { value: 'grid', label: 'Grid' },
          { value: 'pads', label: 'Tap pads' },
          { value: 'beatbox', label: 'Beatbox' },
        ]}
        value={b.view}
        disabled={b.viewLocked}
        onChange={b.setView}
      />
      {manyBars && b.view === 'grid' ? <BarPills beat={b} fill /> : null}
      <BeatStage beat={b} padsAcross={2} padH={PAD_H} settings={settings ? <OpensInView key={b.row ?? `${b.hit?.sound} ${b.hit?.step}`}>{settings}</OpensInView> : null} />
      {b.view === 'beatbox' ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <SwingKnob beat={b} diameter={52} beside />
          </View>
          {toAdd.length > 0 ? <MoreMenu label="Add a sound" title="Add a sound" items={toAdd} disabled={b.disabled} trigger={(show) => <Button title="Add a sound" small disabled={b.disabled} onPress={show} />} /> : null}
          <MoreMenu items={more} label="More for this beat" icon="ellipsis" fallback="⋯" diameter={36} color={c.ink} background={c.fill} />
        </View>
      )}
      <SongBars beat={b} />
      <BeatStatus beat={b} />
    </View>
  );
}
