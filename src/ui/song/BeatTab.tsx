import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { playingLine } from '../../core/beatParts';
import { Button, pressDim, Segmented, tap } from '../kit';
import { MenuPill } from '../MenuPill';
import { MoreMenu } from '../MoreMenu';
import type { MenuItem } from '../menu';
import { radius, size, space, useColors, useWideScale, weight } from '../theme';
import { BarPills, BeatStage, BeatStatus, beatSettings, SongBars, soundsToAdd, SwingKnob } from './BeatParts';
import { DrawerBar } from './DeskDrawer';
import { useDrumKit } from './DrumSound';
import { useBeat, type Beat, type BeatProps } from './useBeat';

/** The parts' column, and the one with Swing or the settings of what was tapped. */
const PARTS_W = 160;
const SIDE_W = 190;
/** Narrower than this and the parts are a menu, so the squares keep their room. */
const PARTS_FROM = 1080;
/** A row of squares: as tall as fits every row, between these. */
const ROW_LEAST = 24;
const ROW_MOST = 40;
/** What's left under the rows for the top of the 808, so there's a sign of it. */
const PEEK = 34;

/**
 * A Drums track's beat in the drawer of a wide window (DeskDrawer.tsx): the parts' beats at the left, the whole bar
 * with a mute and a solo in each row, and Swing at the right, where a row's or a hit's settings open. The column keeps
 * its width whichever it shows, so the squares never move. A phone has it in BeatPanel.tsx, from the same pieces.
 */
export function BeatTab({ head, ...props }: BeatProps & { head: React.ReactNode }) {
  const c = useColors();
  const scale = useWideScale();
  const b = useBeat(props);
  const kit = useDrumKit(props);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const listed = room.width >= PARTS_FROM;
  const rows = b.rows.length;
  const rowH = Math.max(ROW_LEAST, Math.min(ROW_MOST, Math.floor((room.height - (b.app ? 0 : PEEK) - (rows - 1) * 4) / rows)));
  const settings = beatSettings(b);
  const toAdd = soundsToAdd(b);
  const more: MenuItem[] = [{ title: b.loop.title, icon: 'repeat', checked: b.loop.on, disabled: b.loop.disabled, onPress: b.loop.toggle }, ...b.actions];
  const toggleView = (view: 'pads' | 'beatbox') => b.setView(b.view === view ? 'grid' : view);
  const card = { borderRadius: radius.lg, backgroundColor: c.surface } as const;
  return (
    <>
      <DrawerBar
        head={head}
        middle={
          <>
            {listed ? null : <MenuPill text={b.shownPart.name} label={`${b.shownPart.title}. Pick another part's beat.`} title="Beats" items={b.parts.map((p) => ({ title: p.title, checked: p.key === b.shownPart.key, onPress: () => b.pickPart(p.key) }))} />}
            <Segmented
              fit
              compact
              options={[
                { value: 'beat', label: 'Main beat' },
                { value: 'fill', label: 'Fill for last bar' },
              ]}
              value={b.part}
              onChange={(p) => (p === 'fill' ? b.pickFill() : b.pickBar(b.bar))}
            />
            <BarPills beat={b} />
            {b.help.button}
          </>
        }
      >
        <Button title="Tap pads" small on={b.view === 'pads'} disabled={b.viewLocked} onPress={() => toggleView('pads')} />
        <Button title="Beatbox" small on={b.view === 'beatbox'} disabled={b.viewLocked} onPress={() => toggleView('beatbox')} />
        {toAdd.length > 0 ? <MoreMenu label="Add a sound" title="Add a sound" items={toAdd} disabled={b.disabled} trigger={(show) => <Button title="Add a sound" small disabled={b.disabled} onPress={show} />} /> : null}
        <MoreMenu items={more} label="More for this beat" icon="ellipsis" fallback="⋯" diameter={32} color={c.ink} background={c.fill} />
      </DrawerBar>
      <View onLayout={(e) => setRoom({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height - space.md })} style={{ flex: 1, flexDirection: 'row', gap: space.lg, paddingHorizontal: space.lg }}>
        {listed ? (
          <ScrollView style={{ flexGrow: 0, width: Math.round(PARTS_W * scale) }} contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }}>
            {kit.pill}
            {kit.more}
            {b.parts.map((p) => (
              <PartCard key={p.key} part={p} on={p.key === b.shownPart.key} color={b.color} onPress={() => b.pickPart(p.key)} />
            ))}
          </ScrollView>
        ) : null}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.lg, paddingBottom: space.lg }}>
          {b.help.panel}
          {room.width > 0 ? <BeatStage beat={b} rowH={rowH} toggles padsAcross={4} padH={Math.max(72, Math.min(120, Math.floor((room.height - 70) / Math.ceil(rows / 4))))} /> : null}
          <SongBars beat={b} />
        </ScrollView>
        <View style={{ width: Math.round(SIDE_W * scale), paddingBottom: space.md }}>
          <ScrollView style={[{ flex: 1 }, card]} contentContainerStyle={{ flexGrow: 1, padding: space.md, gap: space.md }}>
            {settings ?? (
              <>
                {listed ? null : (
                  <>
                    {kit.pill}
                    {kit.more}
                  </>
                )}
                <View style={{ flexGrow: 1, justifyContent: 'center' }}>
                  <SwingKnob beat={b} diameter={Math.round(84 * scale)} />
                </View>
                {b.head ? <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{playingLine(b.head, b.song)}</Text> : null}
                <BeatStatus beat={b} />
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </>
  );
}

/** One part's beat in the list: its name and the bars it plays, in the track's color while it's the one shown. */
function PartCard({ part: p, on, color, onPress }: { part: Beat['parts'][number]; on: boolean; color: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${p.title}, ${p.bars}${p.silent ? ', no hits' : ''}`}
      onPress={() => {
        if (!on) tap();
        onPress();
      }}
      style={pressDim({ paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: on ? color : c.fill })}
    >
      <Text numberOfLines={1} style={{ color: on ? c.onTrack : c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{p.title}</Text>
      <Text numberOfLines={1} style={{ color: on ? c.onTrack : c.inkSoft, fontSize: size.caption }}>{p.silent ? 'No hits' : p.bars}</Text>
    </Pressable>
  );
}
