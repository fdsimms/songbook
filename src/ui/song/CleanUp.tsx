import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { HISS_HINTS, HISS_LABELS, HUM_CHOICES, HUM_NOTE, cleanOf, cleanRefusal, cleanWork, cleanedAs, cleansAnything, hissLeftText, humDetailText, nothingToCleanText } from '../../core/clean';
import type { CleanSettings, HumAt, Song, Take, Track, TrackClean } from '../../core/types';
import { CLEAN_ABOUT } from '../../core/trackPanel';
import { cleanUnavailable, useHeard } from '../../state/clean';
import type { Storage } from '../../state/storage';
import { useCleanStatus } from '../../state/useClean';
import { Body, Button, Chips, Switch } from '../kit';
import { size, space, useColors, weight } from '../theme';
import { CleanPreview } from './CleanPreview';
import { Effect } from './EffectParts';

/**
 * Clean up's settings (src/core/clean.ts): how much hiss to take out, and the hum's note, with what
 * was found in the recording's quiet parts once it's been listened to (`found`, undefined until then).
 * `hissLeft` says which recordings have no quiet moment to learn the hiss from, so theirs stays.
 * On a track's effects (`TrackCleanUp`) and for a cleaned version of a take (SynthVersion.tsx).
 */
export function CleanControls({
  settings: s,
  found,
  hissLeft,
  onChange,
}: {
  settings: CleanSettings;
  found: HumAt | null | undefined;
  hissLeft: string | null;
  onChange: (s: CleanSettings) => void;
}) {
  const [changing, setChanging] = useState(false);
  const hissHint = HISS_HINTS[s.hiss];
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <SubLabel>Hiss</SubLabel>
        <Chips options={HISS_LABELS.map((title, value) => ({ value, title }))} value={s.hiss} onPick={(hiss) => onChange({ ...s, hiss })} label={(l) => `Hiss: ${l}`} />
        {s.hiss > 0 && hissLeft ? <Body>{hissLeft}</Body> : null}
        {hissHint ? <Body soft>{hissHint}</Body> : null}
      </View>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <SubLabel>Hum</SubLabel>
            <Body>{humDetailText(s.hum, found)}</Body>
          </View>
          {s.hum ? <Button title={changing ? 'Done' : 'Change'} kind="ghost" onPress={() => setChanging(!changing)} /> : null}
          <Switch
            value={s.hum !== null}
            accessibilityLabel="Remove hum"
            onValueChange={(on) => {
              if (!on) setChanging(false);
              onChange({ ...s, hum: on ? (found ?? 50) : null });
            }}
          />
        </View>
        {changing && s.hum ? (
          <>
            <Chips options={HUM_CHOICES.map((hz) => ({ value: hz, title: `${hz} Hz` }))} value={s.hum} onPick={(hum) => onChange({ ...s, hum })} label={(l) => `Hum: ${l}`} />
            <Body soft>{HUM_NOTE}</Body>
          </>
        ) : null}
      </View>
    </View>
  );
}

/** The file a track's hum is listened for in: the take its first clip plays. */
function firstTakeOf(song: Song, track: Track): Take | undefined {
  return track.clips.length > 0 ? song.takes.find((t) => t.id === track.clips[0].takeId) : undefined;
}

function firstTakePath(song: Song, track: Track, storage: Storage | null): string | null {
  const take = firstTakeOf(song, track);
  return take && storage ? storage.library.path(song.id, take.file) : null;
}

/** Clean up as the first of a track's effects, before pitch correction: its switch, its settings while on, and how the cleaning is going. */
export function TrackCleanUp({ song, track, storage, disabled, onChange }: { song: Song; track: Track; storage: Storage | null; disabled: boolean; onChange: (clean: TrackClean) => void }) {
  const c = useColors();
  // The first take is listened to for a hum. While hiss is being taken out, so is every take the track
  // plays, for the ones with no quiet moment to learn it from: their hiss stays, and this says so.
  const first = firstTakePath(song, track, storage);
  const firstTake = firstTakeOf(song, track);
  const cleaning = track.clean?.on && track.clean.hiss > 0 && storage ? cleanWork(song, track).map(({ take }) => ({ name: take.name, path: storage.library.path(song.id, take.file) })) : [];
  const heard = useHeard([...new Set([...(first ? [first] : []), ...cleaning.map((t) => t.path)])], storage);
  const found = first ? heard.get(first)?.hum : undefined;
  const hissLeft = hissLeftText(cleaning.filter((t) => heard.get(t.path)?.quiet.length === 0).map((t) => t.name));
  const clean = cleanOf(track, found ?? null);
  const status = useCleanStatus(track.id);
  const unavailable = cleanUnavailable();
  return (
    <Effect title="Clean up" about={CLEAN_ABOUT} on={clean.on} onToggle={(on) => onChange({ ...clean, on })}>
      <CleanControls settings={clean} found={found} hissLeft={hissLeft} onChange={(s) => onChange({ ...s, on: clean.on })} />
      <CleanPreview path={first} name={track.name} settings={clean} storage={storage} disabled={disabled} refusal={firstTake ? cleanRefusal(firstTake) : null} />
      <Body soft>
        Everything on {track.name} is cleaned, new recordings too. It's made again in the background when you change these. Turn it off to hear it as recorded.
      </Body>
      {unavailable ? (
        <Body soft>{unavailable}</Body>
      ) : status?.making ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <ActivityIndicator size="small" color={c.inkSoft} />
          <Body soft>Cleaning {track.name}</Body>
        </View>
      ) : status && !status.making ? (
        <Body soft>
          Couldn't clean {track.name}. {status.failed}
        </Body>
      ) : null}
    </Effect>
  );
}

/**
 * A cleaned version of one take, from the take's menu (SynthVersion.tsx): the settings, and the button
 * that makes it. The take is listened to for a hum once this is open, and the hum found is picked for
 * it unless a hum was already set (`humSet`: picked here, or taken from a track that plays the take).
 */
export function CleanedVersionForm({
  song,
  take,
  storage,
  disabled,
  settings,
  humSet,
  onChange,
  onMake,
  onCancel,
}: {
  song: Song;
  take: Take;
  storage: Storage | null;
  disabled: boolean;
  settings: CleanSettings;
  humSet: boolean;
  onChange: (s: CleanSettings, humSet: boolean) => void;
  onMake: () => void;
  onCancel: () => void;
}) {
  const c = useColors();
  const path = storage ? storage.library.path(song.id, take.file) : null;
  const heard = useHeard(path ? [path] : [], storage).get(path ?? '');
  const found = heard?.hum;
  useEffect(() => {
    if (found !== undefined && !humSet) onChange({ ...settings, hum: found }, true);
  }, [found, humSet, settings, onChange]);
  // A take with no quiet moment keeps its hiss, so with no hum picked either there's nothing to make.
  const nothingLeft = !!heard && cleansAnything(settings) && !cleansAnything(cleanedAs(settings, heard.quiet));
  const hissLeft = heard && heard.quiet.length === 0 && !nothingLeft ? hissLeftText([take.name]) : null;
  const refusal =
    cleanUnavailable() ?? cleanRefusal(take) ?? (!cleansAnything(settings) ? 'Pick how much hiss or which hum to take out.' : nothingLeft ? nothingToCleanText(take.name) : null);
  return (
    <View style={{ gap: space.md }}>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Cleaned version</Text>
      <CleanControls settings={settings} found={found} hissLeft={hissLeft} onChange={(s) => onChange(s, humSet || s.hum !== settings.hum)} />
      <CleanPreview path={path} name={take.name} settings={settings} storage={storage} disabled={disabled} refusal={cleanRefusal(take)} />
      {refusal ? <Body soft>{refusal}</Body> : null}
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button title="Make cleaned version" icon="wand.and.stars" kind="primary" disabled={!!refusal || !storage || disabled} onPress={onMake} />
          <Button title="Cancel" kind="ghost" onPress={onCancel} />
        </View>
        <Body soft>The original take is kept.</Body>
      </View>
    </View>
  );
}

function SubLabel({ children }: { children: string }) {
  const c = useColors();
  return <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{children}</Text>;
}
