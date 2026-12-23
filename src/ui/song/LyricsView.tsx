import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ChordView } from '../../core/chords';
import type { Settings } from '../../core/types';
import { Card, Divider, Icon, Row, Segmented, Switch } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';
import Animated from 'react-native-reanimated';
import { appear } from '../motion';

export const VIEW_LABEL: Record<ChordView, string> = { chords: 'Chords', shapes: 'Capo shapes', numbers: 'Numbers' };

/**
 * View, at the end of the Lyrics tab's top row: opens the panel of what the lyrics show and the tools that
 * open beside them, so the lyrics start near the top. `count` is how many of those are on, shown on the
 * button so a closed panel still says something is.
 */
export function LyricsViewButton({ count, open, onPress }: { count: number; open: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `View, ${count} on` : 'View'}
      accessibilityState={{ expanded: open }}
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        minHeight: 34,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        backgroundColor: open ? c.accentSoft : c.fill,
        cursor: 'pointer',
        opacity: pressed ? dim.pressed : 1,
      })}
    >
      <Text style={{ color: open ? c.accent : c.ink, fontSize: size.small, fontWeight: weight.semibold }}>View</Text>
      {count > 0 ? (
        <View style={{ minWidth: 18, height: 18, borderRadius: radius.pill, paddingHorizontal: space.xs, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.onAccent, fontSize: size.tiny, fontWeight: weight.bold }}>{count}</Text>
        </View>
      ) : (
        <Icon name={open ? 'chevron.up' : 'chevron.down'} color={open ? c.accent : c.inkFaint} size={11} fallback={open ? '⌃' : '⌄'} />
      )}
    </Pressable>
  );
}

/** How many of the panel's switches are on, for the button. */
export function lyricsViewCount({ mode, settings, rhymes, scraps, marks }: { mode: 'edit' | 'read'; settings: Settings; rhymes: boolean; scraps: boolean; /** Whether Syllables, Rhyme scheme, Stresses and Chord tray are offered (read, with lyrics). */ marks: boolean }): number {
  const shown = mode === 'read' && marks ? [settings.syllables, settings.rhymeScheme, settings.stresses, settings.chordTray] : [];
  return [...shown, rhymes, scraps].filter(Boolean).length;
}

/**
 * The panel View opens: in Read, what's drawn on the lyrics (syllable counts, the rhyme scheme, stresses), the chord tray, how
 * chords are written and the key; in Edit, Focus writing. Rhymes and Scraps open their panels under the
 * lyrics in both. Each is a row with a switch, as in Settings.
 */
export function LyricsViewPanel({
  mode,
  settings,
  updateSettings,
  marks,
  views,
  view,
  keyControl,
  rhymes,
  onRhymes,
  scraps,
  onScraps,
  onFocus,
}: {
  mode: 'edit' | 'read';
  settings: Settings;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  /** Whether Syllables, Rhyme scheme, Stresses and Chord tray are offered (read, with lyrics). */
  marks: boolean;
  /** The ways the chords can be written; the choice is offered when there's more than one. */
  views: ChordView[];
  view: ChordView;
  /** The Key pill (KeySwipe), when the lyrics have chords to move. */
  keyControl?: React.ReactNode;
  rhymes: boolean;
  onRhymes: () => void;
  scraps: boolean;
  onScraps: () => void;
  /** Edit only: opens Focus writing. */
  onFocus?: () => void;
}) {
  const c = useColors();
  const rows: React.ReactNode[] = [];
  if (mode === 'read' && marks) {
    rows.push(
      <Row key="syllables" title="Syllables" subtitle="How many in each line">
        <Switch accessibilityLabel="Syllables" value={settings.syllables} onValueChange={() => void updateSettings({ syllables: !settings.syllables })} />
      </Row>,
      <Row key="scheme" title="Rhyme scheme" subtitle="A letter for each rhyme">
        <Switch accessibilityLabel="Rhyme scheme" value={settings.rhymeScheme} onValueChange={() => void updateSettings({ rhymeScheme: !settings.rhymeScheme })} />
      </Row>,
      <Row key="stresses" title="Stresses" subtitle="Which syllables are stressed">
        <Switch accessibilityLabel="Stresses" value={settings.stresses} onValueChange={() => void updateSettings({ stresses: !settings.stresses })} />
      </Row>,
      <Row key="tray" title="Chord tray" subtitle="Chords to drag onto a word">
        <Switch accessibilityLabel="Chord tray" value={settings.chordTray} onValueChange={() => void updateSettings({ chordTray: !settings.chordTray })} />
      </Row>,
    );
  }
  rows.push(
    <Row key="rhymes" title="Rhymes" subtitle="Rhymes and near rhymes for a word">
      <Switch accessibilityLabel="Rhymes" value={rhymes} onValueChange={onRhymes} />
    </Row>,
    <Row key="scraps" title="Scraps" subtitle="Lines and ideas that aren't a song yet">
      <Switch accessibilityLabel="Scraps" value={scraps} onValueChange={onScraps} />
    </Row>,
  );
  if (mode === 'edit' && onFocus) rows.push(<Row key="focus" title="Focus writing" subtitle="The lyrics on a bare page, full screen" onPress={onFocus} />);
  const chords = mode === 'read' && (views.length > 1 || keyControl);
  return (
    <Animated.View entering={appear}>
    <Card>
      {rows.map((row, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <Divider inset={space.lg} /> : null}
          {row}
        </React.Fragment>
      ))}
      {chords ? (
        <>
          <Divider />
          <View style={{ padding: space.lg, gap: space.md }}>
            {views.length > 1 ? <Segmented fit options={views.map((v) => ({ value: v, label: VIEW_LABEL[v] }))} value={view} onChange={(chordView) => void updateSettings({ chordView })} /> : null}
            {keyControl}
          </View>
        </>
      ) : null}
    </Card>
    </Animated.View>
  );
}
