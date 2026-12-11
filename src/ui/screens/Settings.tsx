import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SongAudio } from '../../../modules/song-audio';
import type { OutputKind } from '../../core/types';
import { useApp } from '../../state/AppState';
import { measureRecordingDelay } from '../../state/measure';
import { Body, Button, Card, Divider, Icon, Label, Segmented, Slider, Switch } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';

const OUTPUT_LABEL: Record<OutputKind, string> = {
  speaker: 'Speaker',
  wired: 'Wired headphones',
  bluetooth: 'Bluetooth headphones',
  other: 'Other outputs',
};

function ms(seconds: number): string {
  const n = Math.round(seconds * 1000);
  return `${n > 0 ? '+' : ''}${n} ms`;
}

/** Where songs are kept, the metronome and count-in, and lining up new layers (this device only). */
export function SettingsScreen() {
  const c = useColors();
  const router = useRouter();
  const { storage, settings, updateSettings, setICloud } = useApp();
  const [moving, setMoving] = useState(false);
  const [moveNote, setMoveNote] = useState<string | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [measureNote, setMeasureNote] = useState<string | null>(null);
  // The slider moves smoothly and saves once it's let go.
  const [clickVolume, setClickVolume] = useState(settings.clickVolume);
  useEffect(() => setClickVolume(settings.clickVolume), [settings.clickVolume]);
  const route = SongAudio?.route() ?? null;

  async function toggleICloud(on: boolean) {
    setMoving(true);
    setMoveNote(null);
    try {
      const { moved, left } = await setICloud(on);
      const where = on ? 'iCloud Drive' : 'this device';
      const parts = [`Moved ${moved} ${moved === 1 ? 'song' : 'songs'} to ${where}.`];
      if (left > 0) parts.push(`${left} ${left === 1 ? 'was' : 'were'} already there and stayed as they were.`);
      setMoveNote(parts.join(' '));
    } catch (e) {
      setMoveNote(`Couldn't move your songs. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setMoving(false);
    }
  }

  async function measure() {
    if (!storage) return;
    setMeasuring(true);
    setMeasureNote(null);
    try {
      const result = await measureRecordingDelay(storage);
      if (!result.ok) {
        setMeasureNote(result.reason);
        return;
      }
      await updateSettings({ extraDelay: { ...settings.extraDelay, [result.output]: result.extra } });
      setMeasureNote(`${OUTPUT_LABEL[result.output]}: new layers are moved back by ${Math.round(result.measured * 1000)} ms.`);
    } catch (e) {
      setMeasureNote(`Couldn't measure. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setMeasuring(false);
    }
  }

  const nudge = (kind: OutputKind, by: number) =>
    void updateSettings({ extraDelay: { ...settings.extraDelay, [kind]: Math.round((settings.extraDelay[kind] + by) * 1000) / 1000 } });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.lg, gap: space.xl, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <View style={{ gap: space.sm }}>
        <Label>Where songs are kept</Label>
        <Card style={{ padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Keep songs in iCloud Drive</Text>
            <Switch
              value={storage?.location === 'icloud'}
              disabled={moving || !storage?.iCloudAvailable}
              onValueChange={(on) => void toggleICloud(on)}
              accessibilityLabel="Keep songs in iCloud Drive"
            />
          </View>
          <Body soft>
            {!storage
              ? 'Opening your songs…'
              : !storage.iCloudAvailable
                ? "iCloud Drive isn't available on this device, so songs are kept on it. To use iCloud Drive, sign in to iCloud and turn on iCloud Drive in the Settings app."
                : storage.location === 'icloud'
                  ? 'Your songs are in iCloud Drive, in the Tinpan folder, so they show up on your Mac too. You can open the recordings in the Files app or Finder.'
                  : "Your songs are only on this device. Turn this on to see them on your Mac and keep a copy in iCloud."}
          </Body>
          {moveNote ? <Body>{moveNote}</Body> : null}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Metronome</Label>
        <Card style={{ padding: space.lg, gap: space.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Click while playing and recording layers</Text>
            <Switch value={settings.metronome} onValueChange={(metronome) => void updateSettings({ metronome })} accessibilityLabel="Metronome" />
          </View>
          <View style={{ gap: space.xs }}>
            <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Count-in before recording a layer</Text>
            <Segmented
              options={[
                { value: '0', label: 'None' },
                { value: '1', label: '1 bar' },
                { value: '2', label: '2 bars' },
              ]}
              value={String(Math.min(2, settings.countInBars))}
              onChange={(v) => void updateSettings({ countInBars: Number(v) })}
            />
          </View>
          <View style={{ gap: space.xs }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Click volume</Text>
              <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{Math.round(clickVolume * 100)}%</Text>
            </View>
            <Slider label="Click volume" value={clickVolume} onChange={setClickVolume} onDone={(v) => void updateSettings({ clickVolume: v })} />
          </View>
          <Body soft>The count-in plays even with the metronome off. Both need the song's tempo, set on its Lyrics tab.</Body>
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Hearing yourself</Label>
        <Card style={{ padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Hear the microphone in headphones while recording</Text>
            <Switch value={settings.monitor} onValueChange={(monitor) => void updateSettings({ monitor })} accessibilityLabel="Hear the microphone while recording" />
          </View>
          <Body soft>
            Only with wired headphones. Bluetooth headphones play it back too late to sing along to, and on the speaker the microphone would hear itself.
          </Body>
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Share mix</Label>
        <Card style={{ padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Make the mix a usual loudness</Text>
            <Switch value={settings.levelMix} onValueChange={(levelMix) => void updateSettings({ levelMix })} accessibilityLabel="Make the mix a usual loudness" />
          </View>
          <Body soft>A quiet mix is turned up and one that would distort is turned down, so it plays at about the level of other songs. The layers themselves don't change.</Body>
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Lining up new layers</Label>
        <Card style={{ padding: space.lg, gap: space.md }}>
          <Body>
            Sound takes a moment to reach your ears and come back through the microphone, so a new layer is moved back to line up with the
            others. Bluetooth headphones add the most. Measure it once for each kind of headphones you use.
          </Body>
          {route ? (
            <View style={{ gap: 2 }}>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>Sound is going to: {OUTPUT_LABEL[route.output]}</Text>
              <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>
                The phone reports {Math.round((route.inputLatency + route.outputLatency) * 1000)} ms.
              </Text>
            </View>
          ) : null}
          <Button title="Measure" icon="waveform" kind="primary" busy={measuring} disabled={!SongAudio} onPress={() => void measure()} />
          <Body soft>
            This plays eight clicks and listens for them. Use a quiet spot with the volume up. With headphones, hold one right next to the bottom of the phone.
          </Body>
          {measureNote ? <Body>{measureNote}</Body> : null}
        </Card>
        <Card>
          {(Object.keys(OUTPUT_LABEL) as OutputKind[]).map((kind, i) => (
            <View key={kind}>
              {i > 0 ? <Divider inset={space.lg} /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.ink, fontSize: size.body }}>{OUTPUT_LABEL[kind]}</Text>
                  <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>{ms(settings.extraDelay[kind])} on top of what the phone reports</Text>
                </View>
                <Button title="−5" accessibilityLabel={`${OUTPUT_LABEL[kind]}: 5 milliseconds less`} onPress={() => nudge(kind, -0.005)} />
                <Button title="+5" accessibilityLabel={`${OUTPUT_LABEL[kind]}: 5 milliseconds more`} onPress={() => nudge(kind, 0.005)} />
              </View>
            </View>
          ))}
        </Card>
        <Body soft>If a new layer still sounds late, add a little; if it sounds early, take some away. A single clip can also be moved on the Layers tab.</Body>
      </View>

      <Pressable onPress={() => router.push('/deleted')} accessibilityRole="button">
        <Card style={{ padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Icon name="trash" color={c.inkSoft} fallback="🗑" />
          <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Recently Deleted</Text>
          <Icon name="chevron.right" color={c.inkFaint} size={14} fallback="›" />
        </Card>
      </Pressable>
    </ScrollView>
  );
}
