import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { isUsualOrder, pluginStep, withStepMoved } from '../../core/effectOrder';
import { effectsOf } from '../../core/effects';
import { pluginsOf } from '../../core/plugins';
import { EFFECT_NAME, addableEffects, effectSummary, effectsNote, hasSoundRow, stripSteps, type StripStep } from '../../core/trackPanel';
import { beatUnitOf } from '../../core/timeSignature';
import type { Song, Track, TrackEffects } from '../../core/types';
import { useInstalledPlugins } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Icon, IconButton, Label } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { InEffectList, SubLabel } from './EffectParts';
import { TrackEffect } from './Effects';
import { PluginChoices, PluginRow, addPlugin, usePluginEdit, type PluginPlayback } from './Plugins';
import { SoundRow } from './SoundRow';

type Edit = (changes: { effects?: TrackEffects; effectOrder?: string[] | undefined }) => void;

/**
 * A track's effects in its panel's Everything view, read like a channel strip: its Sound, then the
 * plugins and effects in the order they play, numbered, each one line saying what it's set to until
 * it's opened (one at a time, with `open`), where it can be moved earlier or later. Add an effect lists
 * the rest, plugins included. Which rows there are and what they say is src/core/trackPanel.ts.
 */
export function EffectStrip({
  song,
  track,
  storage,
  change,
  edit,
  disabled,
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
  disabled: boolean;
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
  // Every row shown since the panel opened stays, so switching an effect off to hear the difference
  // doesn't take its row away; it's under Add an effect again the next time.
  const seen = useRef(new Set<string>());
  const steps = stripSteps(track, seen.current);
  for (const s of steps) seen.current.add(s.step);
  const shown = steps.map((s) => s.step);
  const times = { bpm, beatsPerBar, beatUnit: beatUnitOf(song) };
  let heard = 0;

  const move = (s: StripStep, by: -1 | 1) => edit({ effectOrder: withStepMoved(track, s.step, by, shown) });
  const footer = (s: StripStep, i: number) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small }}>Its place in the order</Text>
      <IconButton icon="chevron.up" label={`Move ${s.name} earlier`} background={c.fill} diameter={36} disabled={i === 0} onPress={() => move(s, -1)} fallback="▴" />
      <IconButton icon="chevron.down" label={`Move ${s.name} later`} background={c.fill} diameter={36} disabled={i === steps.length - 1} onPress={() => move(s, 1)} fallback="▾" />
    </View>
  );

  function addEffect(key: keyof TrackEffects) {
    const e = effectsOf(track);
    seen.current.add(key);
    edit({ effects: { ...e, [key]: { ...e[key], on: true } } });
    setAdding(false);
    onOpen(key);
  }

  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: 2 }}>
        <Label>Effects</Label>
        <Body soft>In the order they play. Each one hears what the one above it made.</Body>
      </View>
      {hasSoundRow(track) ? <SoundRow song={song} track={track} storage={storage} change={change} disabled={disabled} view="everything" /> : null}

      {steps.map((s, i) => {
        const plugin = s.kind === 'plugin' ? pluginsOf(track).find((p) => p.id === s.pluginId) : undefined;
        const row = {
          summary: s.kind === 'effect' ? effectSummary(track, s.effect, times) : !s.on ? 'Off' : plugin?.preset ? `${plugin.preset} preset` : 'Its own settings',
          open: open === s.step,
          onOpen: (o: boolean) => onOpen(o ? s.step : null),
          ordered: true,
          number: s.on ? ++heard : undefined,
          footer: steps.length > 1 ? footer(s, i) : null,
        };
        if (s.kind === 'plugin') {
          return plugin ? <PluginRow key={s.step} song={song} track={track} plugin={plugin} installed={installed} storage={storage} row={row} change={change} playback={playback} /> : null;
        }
        return (
          <InEffectList key={s.step} row={row}>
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
        );
      })}

      {adding ? (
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
                  paddingHorizontal: space.md + 2,
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderBottomWidth: i < all.length - 1 ? 1 : 0,
                  borderBottomColor: c.border,
                  opacity: pressed ? 0.6 : 1,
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
          {isUsualOrder(track) ? null : <Button title="Back to the usual order" small onPress={() => edit({ effectOrder: undefined })} />}
        </View>
      )}
      <Body soft>{effectsNote(track)}</Body>
    </View>
  );
}
