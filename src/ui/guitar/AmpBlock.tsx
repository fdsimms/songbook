import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { effectControls } from '../../core/effectControls';
import { effectsOf } from '../../core/effects';
import { ampPluginOf, TINPAN_AMP, withAmpPlugin, withTinpanAmp, type Guitar } from '../../core/guitar';
import { noPluginsNotice, pluginChoices, pluginNotice, pluginStatus, samePlugin, withPluginOn, type PluginInfo } from '../../core/plugins';
import type { SummaryTimes } from '../../core/trackPanel';
import type { Track, TrackEffects, TrackPlugin } from '../../core/types';
import { changeGuitar, changeGuitarSong, guitarStorage } from '../../state/guitar';
import { deviceName, pluginsUnavailable, useInstalledPlugins, useInstalledPluginsFailure, usePluginFailure } from '../../state/plugins';
import { Icon, pressDim, Segmented } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { CardFrame, DIAL, Dials, useCardControls, useCardInk } from '../song/EffectCardParts';
import { PluginControls, PluginNotice } from '../song/PluginControls';
import { usePluginEdit, type PluginPlayback } from '../song/Plugins';
import { radius, size, space, useColors, weight } from '../theme';
import { useTightForWords } from './room';

/** What a plugin's notices call what plays through it. */
const HOME = 'your guitar';

/**
 * The picked sound's amp, always open on the page: Tinpan's own (src/core/amp.ts) with its knobs, or a plugin from another app in its
 * place, picked from the menu at its top. (The owner's choice, 29 December 2026: the amp and its knobs on the page, over a page of
 * just the sounds with the knobs behind Adjust.)
 */
export function AmpBlock({ guitar, track, times, playback }: { guitar: Guitar; track: Track; times: SummaryTimes; playback: PluginPlayback }) {
  const installed = useInstalledPlugins();
  const plugin = ampPluginOf(track);
  const effects = effectsOf(track);
  const editPlugins = usePluginEdit(track, changeGuitarSong);
  const setEffects = (next: TrackEffects) => changeGuitarSong((s) => ({ ...s, tracks: s.tracks.map((t) => (t.id === track.id ? { ...t, effects: next } : t)) }));
  const on = plugin ? plugin.on : effects.amp.on;
  return (
    <CardFrame
      title="Amp"
      help={plugin ? undefined : 'amp'}
      shape="sheet"
      on={on}
      onToggle={(next) => (plugin ? editPlugins((list) => withPluginOn(list, plugin.id, next)) : setEffects({ ...effects, amp: { ...effects.amp, on: next } }))}
      menu={<AmpMenu plugin={plugin} installed={installed} />}
    >
      {plugin ? (
        <PluginAmp guitar={guitar} track={track} plugin={plugin} installed={installed} edit={editPlugins} playback={playback} />
      ) : (
        <Knobs effects={effects} times={times} onChange={setEffects} />
      )}
    </CardFrame>
  );
}

/** Which amp it is: Tinpan's, or one of the plugins on this device. */
function AmpMenu({ plugin, installed }: { plugin: TrackPlugin | null; installed: PluginInfo[] | null }) {
  const card = useCardInk();
  const tight = useTightForWords();
  const failure = useInstalledPluginsFailure();
  const choices = installed ? pluginChoices(installed) : [];
  const name = plugin?.name ?? TINPAN_AMP;
  const label = `Amp: ${name}`;
  return (
    <MoreMenu
      label={label}
      message={pluginsUnavailable() ?? failure ?? (installed && choices.length === 0 ? noPluginsNotice([]) : undefined)}
      items={[
        { title: TINPAN_AMP, checked: !plugin, onPress: () => changeGuitar(withTinpanAmp) },
        ...choices.map((p, i) => ({
          title: choices.some((o) => o !== p && o.name === p.name) ? `${p.name} by ${p.maker}` : p.name,
          checked: !!plugin && samePlugin(plugin, p),
          ...(i === 0 ? { heading: 'Plugins' } : {}),
          onPress: () => changeGuitar((g) => withAmpPlugin(g, p)),
        })),
      ]}
      trigger={(open) => (
        <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={open} style={pressDim({ maxWidth: tight ? 130 : 190, flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 32, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: card.wash, cursor: 'pointer' })}>
          <Text numberOfLines={1} style={{ flexShrink: 1, color: card.ink, fontSize: size.small, fontWeight: weight.semibold }}>{name}</Text>
          <Icon name="chevron.down" size={11} color={card.ink} fallback="▾" />
        </Pressable>
      )}
    />
  );
}

function Knobs({ effects, times, onChange }: { effects: TrackEffects; times: SummaryTimes; onChange: (next: TrackEffects) => void }) {
  const card = useCardInk();
  const turns = useCardControls(effects, (e) => effectControls(e, 'amp', times), onChange);
  const { knobs, choices } = turns.controls;
  // Five side by side: a little smaller on the narrowest phones, so they don't touch.
  const margins = (space.lg + space.md) * 2;
  const each = (useWindowDimensions().width - margins) / knobs.length - space.xs;
  return (
    <>
      {choices.map((ch) => (
        <Segmented key={ch.id} fit inks={card.segments} options={ch.options} value={ch.value} onChange={(v) => turns.pick(ch.id, v)} />
      ))}
      <View style={{ paddingTop: space.xs }}>
        <Dials knobs={knobs} of="Amp" turns={turns} diameter={Math.min(DIAL.sheet, Math.floor(each))} />
      </View>
    </>
  );
}

/** The plugin's presets and controls, in the amp's place. It goes from the menu, by picking another amp, so it has no Remove. */
function PluginAmp({ guitar, track, plugin, installed, edit, playback }: { guitar: Guitar; track: Track; plugin: TrackPlugin; installed: PluginInfo[] | null; edit: ReturnType<typeof usePluginEdit>; playback: PluginPlayback }) {
  const c = useColors();
  const status = pluginStatus(plugin, installed, usePluginFailure(track.id, plugin.id), false);
  const notice = pluginNotice(plugin, status, HOME, deviceName());
  // Its buttons and presets are the page's, so they're on a piece of it rather than on the sound's color.
  return (
    <View style={{ gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: c.surface }}>
      {notice ? <PluginNotice text={notice} /> : null}
      <PluginControls
        songId={guitar.song.id}
        homeId={track.id}
        plugin={plugin}
        status={status}
        storage={guitarStorage()}
        edit={edit}
        onSheet={(action) => {
          if (action === 'on' || action === 'off') edit((list) => withPluginOn(list, plugin.id, action === 'on'));
          else if (action === 'play') playback.play();
          else playback.stop();
        }}
      />
    </View>
  );
}
