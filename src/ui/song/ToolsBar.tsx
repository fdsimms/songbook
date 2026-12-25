import type { SFSymbol } from 'expo-symbols';
import React from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SLASH_COMMANDS, TOOLS, type LookUpName, type SlashName, type ToolName } from '../../core/slash';
import { Icon, pressDim, tap } from '../kit';
import { useHover } from '../useHover';
import { dim, radius, size, space, stroke, trackColors, useColors, weight } from '../theme';
import { CloseTool, ToolBar, ToolHeader } from './ToolParts';

/** Each tool's name, its picture and its color, which its own parts are drawn in too. */
export const TOOL_LOOK: Record<ToolName, { title: string; icon: SFSymbol; fallback: string; color: string }> = {
  shape: { title: 'Shape', icon: 'square.grid.3x1.below.line.grid.1x2', fallback: '▂', color: trackColors.block[4] },
  sounds: { title: 'Sounds', icon: 'waveform', fallback: '∿', color: trackColors.block[1] },
  deal: { title: 'Deal', icon: 'rectangle.stack', fallback: '▤', color: trackColors.block[0] },
  cut: { title: 'Cut up', icon: 'scissors', fallback: '✂', color: trackColors.block[2] },
  timer: { title: 'Timer', icon: 'timer', fallback: '◷', color: trackColors.block[3] },
};

/** Room for a tile's name at the usual text size: all five fit across the narrowest phone, and with larger text they go onto a second row. */
const LEAST_TILE = 52;

const LOOK_UPS: Record<LookUpName, string> = { rhymes: 'Rhymes', count: 'Syllables', scheme: 'Rhyme scheme', stress: 'Stress', used: 'Used in songs', note: 'Note' };

const hintOf = (name: SlashName) => SLASH_COMMANDS.find((s) => s.name === name)!.hint;

/** Tools in Focus writing, over the keyboard: the writing tools as tiles, and the look-ups that "/" runs under them (src/core/slash.ts). `on` are the ones already on. */
export function ToolsBar({ on, onPick, onClose }: { on: readonly ToolName[]; onPick: (name: SlashName) => void; onClose: () => void }) {
  const c = useColors();
  return (
    <ToolBar>
      <ToolHeader title="Tools">
        <CloseTool onPress={onClose} />
      </ToolHeader>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
        {TOOLS.map((name) => (
          <Tile key={name} name={name} on={on.includes(name)} onPress={() => onPick(name)} />
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: space.xs, alignItems: 'center' }}>
        {(Object.keys(LOOK_UPS) as LookUpName[]).map((name) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityHint={hintOf(name)}
            onPress={() => {
              tap();
              onPick(name);
            }}
            style={pressDim({ minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: c.fill })}
          >
            <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.medium }}>{LOOK_UPS[name]}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </ToolBar>
  );
}

function Tile({ name, on, onPress }: { name: ToolName; on: boolean; onPress: () => void }) {
  const c = useColors();
  const hover = useHover();
  const { fontScale } = useWindowDimensions();
  const { title, icon, fallback, color } = TOOL_LOOK[name];
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hintOf(name)}
      accessibilityState={{ selected: on }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: LEAST_TILE * fontScale,
        minHeight: 62,
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.xs,
        borderRadius: radius.md,
        backgroundColor: color,
        // The ring is always there, so a tool that's on doesn't move its name.
        borderWidth: stroke.ring,
        borderColor: on ? c.onTrack : color,
        cursor: 'pointer',
        opacity: pressed ? dim.pressed : hover.hovered ? 0.88 : 1,
      })}
    >
      <Icon name={icon} color={c.onTrack} size={20} fallback={fallback} />
      <Text numberOfLines={1} style={{ color: c.onTrack, fontSize: size.caption, fontWeight: weight.semibold }}>
        {title}
      </Text>
    </Pressable>
  );
}

/** The button at the start of the chord and section bar that opens them. */
export function ToolsButton({ onPress }: { onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Tools"
      onPress={() => {
        tap();
        onPress();
      }}
      style={pressDim({ minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft })}
    >
      <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.semibold }}>Tools</Text>
    </Pressable>
  );
}
