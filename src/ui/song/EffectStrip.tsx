import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { isUsualOrder, pluginStep, withStepMoved, withStepMovedTo } from '../../core/effectOrder';
import { dropIndex } from '../../core/order';
import { copySources } from '../../core/copyEffects';
import { effectsOf } from '../../core/effects';
import { pluginsOf } from '../../core/plugins';
import { EFFECT_NAME, addableEffects, effectSummary, effectsNote, hasSoundRow, stripSteps, type StripStep } from '../../core/trackPanel';
import { beatUnitOf } from '../../core/timeSignature';
import type { Song, Track, TrackEffects } from '../../core/types';
import { useInstalledPlugins } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Icon, tap } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { CopyEffects } from './CopyEffects';
import { InEffectList, SubLabel } from './EffectParts';
import { TrackEffect } from './Effects';
import { FindPlugins } from './FindPlugins';
import { PluginChoices, PluginRow, addPlugin, usePluginEdit, type PluginPlayback } from './Plugins';
import { useScrollHold } from './ScrollHold';
import { SoundRow } from './SoundRow';

type Edit = (changes: { effects?: TrackEffects; effectOrder?: string[] | undefined }) => void;

/**
 * A track's effects in its panel's Effects section, read like a channel strip: its Sound, then the
 * plugins and effects in the order they play, numbered, each one line saying what it's set to until
 * it's opened (one at a time, with `open`), and dragged by its handle to play earlier or later. Add an effect lists
 * the rest, plugins included. Which rows there are and what they say is src/core/trackPanel.ts.
 */
export function EffectStrip({
  song,
  track,
  storage,
  change,
  edit,
  playing,
  playback,
  bpm,
  beatsPerBar,
  open,
  onOpen,
}: {
  song: Song;
  track: Track;
  storage: Storage | null;
  change: Change;
  edit: Edit;
  /** Whether the song is playing, for the EQ's spectrum. */
  playing: boolean;
  playback: PluginPlayback;
  bpm: number | null;
  beatsPerBar: number;
  /** The row that's open, shared with Clean up and Pitch correction above, so one is open at a time. */
  open: string | null;
  onOpen: (step: string | null) => void;
}) {
  const c = useColors();
  const installed = useInstalledPlugins();
  const editPlugins = usePluginEdit(track, change);
  const [adding, setAdding] = useState(false);
  const [copying, setCopying] = useState(false);
  const [finding, setFinding] = useState(false);
  const sources = copySources(song.tracks, track);
  // Every row shown since the panel opened stays, so switching an effect off to hear the difference
  // doesn't take its row away; it's under Add an effect again the next time.
  const seen = useRef(new Set<string>());
  const steps = stripSteps(track, seen.current);
  for (const s of steps) seen.current.add(s.step);
  const shown = steps.map((s) => s.step);
  const times = { bpm, beatsPerBar, beatUnit: beatUnitOf(song) };
  let heard = 0;

  // The row being dragged by its handle, and how far: the others move aside to show where it lands.
  const [drag, setDrag] = useState<{ step: string; dy: number } | null>(null);
  const heights = useRef(new Map<string, number>());
  const heightList = () => shown.map((step) => heights.current.get(step) ?? 0);
  const from = drag ? shown.indexOf(drag.step) : -1;
  const to = drag ? dropIndex(heightList(), from, drag.dy) : -1;
  const offset = (i: number): number => {
    if (!drag || from < 0) return 0;
    if (i === from) return drag.dy;
    const h = heights.current.get(drag.step) ?? 0;
    if (from < to && i > from && i <= to) return -h;
    if (to < from && i >= to && i < from) return h;
    return 0;
  };
  const drop = (s: StripStep, dy: number | null) => {
    setDrag(null);
    if (dy === null) return;
    const at = dropIndex(heightList(), shown.indexOf(s.step), dy);
    if (at !== shown.indexOf(s.step)) edit({ effectOrder: withStepMovedTo(track, s.step, at, shown) });
  };
  const grip = (s: StripStep) =>
    steps.length > 1 ? (
      <DragGrip
        name={s.name}
        onMove={(dy) => setDrag({ step: s.step, dy })}
        onDrop={(dy) => drop(s, dy)}
        onStep={(by) => edit({ effectOrder: withStepMoved(track, s.step, by, shown) })}
      />
    ) : null;

  function addEffect(key: keyof TrackEffects) {
    const e = effectsOf(track);
    seen.current.add(key);
    edit({ effects: { ...e, [key]: { ...e[key], on: true } } });
    setAdding(false);
    onOpen(key);
  }

  return (
    <View style={{ gap: space.md }}>
      <Body soft>In the order they play. Each one hears what the one above it made.</Body>
      {hasSoundRow(track) ? <SoundRow song={song} track={track} storage={storage} change={change} /> : null}

      {steps.length > 0 ? (
      <View style={{ marginBottom: -space.md }}>
        {steps.map((s, i) => {
          const plugin = s.kind === 'plugin' ? pluginsOf(track).find((p) => p.id === s.pluginId) : undefined;
          const row = {
            summary: s.kind === 'effect' ? effectSummary(track, s.effect, times) : !s.on ? 'Off' : plugin?.preset ? `${plugin.preset} preset` : 'Its own settings',
            open: open === s.step,
            onOpen: (o: boolean) => onOpen(o ? s.step : null),
            ordered: true,
            number: s.on ? ++heard : undefined,
            grip: grip(s),
          };
          const lifted = drag?.step === s.step;
          return (
            <View
              key={s.step}
              onLayout={(e) => heights.current.set(s.step, e.nativeEvent.layout.height)}
              style={{
                paddingBottom: space.md,
                transform: [{ translateY: offset(i) }],
                zIndex: lifted ? 1 : 0,
                backgroundColor: lifted ? c.surface : undefined,
                opacity: lifted ? 0.92 : 1,
              }}
            >
              {s.kind === 'plugin' ? (
                plugin ? <PluginRow song={song} home={{ id: track.id, name: track.name, edit: editPlugins }} plugin={plugin} installed={installed} storage={storage} row={row} playback={playback} /> : null
              ) : (
                <InEffectList row={row}>
                  <TrackEffect
                    track={track}
                    effect={s.effect}
                    bpm={bpm}
                    beatsPerBar={beatsPerBar}
                    beatUnit={times.beatUnit}
                    onChange={(effects) => edit({ effects })}
                    spectrum={{ kind: 'track', song, track, storage, live: playing }}
                  />
                </InEffectList>
              )}
            </View>
          );
        })}
      </View>
      ) : null}

      {copying && sources.length > 0 ? (
        <CopyEffects
          track={track}
          sources={sources}
          times={times}
          onCopy={(effects, copied) => {
            for (const k of copied) seen.current.add(k);
            edit({ effects });
            setCopying(false);
          }}
          onCancel={() => setCopying(false)}
        />
      ) : finding ? (
        <FindPlugins installed={installed} onDone={() => setFinding(false)} />
      ) : adding ? (
        <View style={{ gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
          <SubLabel>Add an effect</SubLabel>
          <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.bg }}>
            {addableEffects(track, seen.current).map((key, i, all) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`Add ${EFFECT_NAME[key]}`}
                onPress={() => addEffect(key)}
                style={({ pressed }) => ({
                  minHeight: 48,
                  paddingHorizontal: space.md,
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderBottomWidth: i < all.length - 1 ? 1 : 0,
                  borderBottomColor: c.border,
                  opacity: pressed ? dim.pressed : 1,
                })}
              >
                <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>{EFFECT_NAME[key]}</Text>
                <Icon name="plus" color={c.song} size={18} fallback="+" />
              </Pressable>
            ))}
          </View>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium, marginTop: space.sm }}>Plugins</Text>
          <PluginChoices
            installed={installed}
            onFind={() => setFinding(true)}
            onPick={(info) => {
              const id = addPlugin(editPlugins, info);
              setAdding(false);
              onOpen(pluginStep(id));
            }}
          />
          <Button title="Cancel" kind="ghost" onPress={() => setAdding(false)} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button title="Add an effect" icon="plus" small onPress={() => setAdding(true)} />
          {sources.length > 0 ? <Button title="Copy effects from..." icon="doc.on.doc" small onPress={() => setCopying(true)} /> : null}
          {isUsualOrder(track) ? null : <Button title="Back to the usual order" small onPress={() => edit({ effectOrder: undefined })} />}
        </View>
      )}
      <Body soft>{effectsNote(track)}</Body>
    </View>
  );
}

/**
 * The handle an effect's row is dragged by, up or down the list, to change where it plays. The panel's
 * scroll holds still while it's held. VoiceOver moves it a place at a time instead.
 */
function DragGrip({ name, onMove, onDrop, onStep }: { name: string; onMove: (dy: number) => void; /** Where it was let go, or null when the drag was taken away. */ onDrop: (dy: number | null) => void; onStep: (by: -1 | 1) => void }) {
  const c = useColors();
  const hold = useScrollHold('down');
  const latest = useRef({ onMove, onDrop });
  latest.current = { onMove, onDrop };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          hold(true);
          tap();
          latest.current.onMove(0);
        },
        onPanResponderMove: (_e, g) => latest.current.onMove(g.dy),
        onPanResponderRelease: (_e, g) => {
          hold(false);
          latest.current.onDrop(g.dy);
        },
        onPanResponderTerminate: () => {
          hold(false);
          latest.current.onDrop(null);
        },
      }),
    [hold],
  );
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityLabel={`Move ${name}`}
      accessibilityHint="Drag up or down to change where it plays in the order."
      accessibilityActions={[
        { name: 'earlier', label: 'Move earlier' },
        { name: 'later', label: 'Move later' },
      ]}
      onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'earlier' ? -1 : 1)}
      style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name="line.3.horizontal" color={c.inkFaint} size={16} fallback="≡" />
    </View>
  );
}
