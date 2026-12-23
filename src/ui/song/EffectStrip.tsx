import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { isUsualOrder, pluginStep, withStepMoved, withStepMovedTo } from '../../core/effectOrder';
import { copySources } from '../../core/copyEffects';
import { effectsOf } from '../../core/effects';
import { pluginsOf } from '../../core/plugins';
import { EFFECT_NAME, addableEffects, effectSummary, effectsNote, hasSoundRow, stripSteps, type StripStep } from '../../core/trackPanel';
import { beatUnitOf } from '../../core/timeSignature';
import type { Song, Track, TrackEffects } from '../../core/types';
import { useInstalledPlugins } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { DragGrip, DragRow, useDragRows } from '../DragRows';
import { Body, Button, Icon } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { CopyEffects } from './CopyEffects';
import { InEffectList, SubLabel } from './EffectParts';
import { TrackEffect } from './Effects';
import { FindPlugins } from './FindPlugins';
import { PluginChoices, PluginRow, addPlugin, usePluginEdit, type PluginPlayback } from './Plugins';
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

  const drag = useDragRows(shown, (from, to) => edit({ effectOrder: withStepMovedTo(track, shown[from], to, shown) }));
  const grip = (s: StripStep) => (steps.length > 1 ? <DragGrip rows={drag} id={s.step} name={s.name} color={s.on ? c.onTrack : undefined} hint="Drag up or down to change where it plays in the order." onStep={(by) => edit({ effectOrder: withStepMoved(track, s.step, by, shown) })} /> : null);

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
      <View style={{ marginBottom: -space.sm }}>
        {steps.map((s) => {
          const plugin = s.kind === 'plugin' ? pluginsOf(track).find((p) => p.id === s.pluginId) : undefined;
          const row = {
            summary: s.kind === 'effect' ? effectSummary(track, s.effect, times) : !s.on ? 'Off' : plugin?.preset ? `${plugin.preset} preset` : 'Its own settings',
            open: open === s.step,
            onOpen: (o: boolean) => onOpen(o ? s.step : null),
            ordered: true,
            number: s.on ? ++heard : undefined,
            grip: grip(s),
          };
          return (
            <DragRow key={s.step} rows={drag} id={s.step} style={{ paddingBottom: space.sm }}>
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
            </DragRow>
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
                <Icon name="plus" color={c.accent} size={18} fallback="+" />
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
