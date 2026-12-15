import { useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { SongAudio } from '../../../modules/song-audio';
import { failureText } from '../../core/failure';
import { DEFAULT_SETTINGS } from '../../core/library';
import { fontOption, THEME_CHOICES } from '../../core/appearance';
import type { OutputKind } from '../../core/types';
import { useApp } from '../../state/AppState';
import { measureRecordingDelay } from '../../state/measure';
import { clampTyped } from '../../core/typedValue';
import { Body, Button, Group, Row, Segmented, Slider, Stepper, Switch } from '../kit';
import { TypedValue } from '../TypedValue';
import { RecordingGroup } from '../RecordingGroup';
import { ScreenHeader } from '../ScreenHeader';
import { size, space, useColors, useContentMax } from '../theme';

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

/**
 * How the app looks, where songs are kept, the metronome and count-in, the microphone, and lining up new layers (this device only).
 * `at` is a group's title to scroll to, from a search result (src/core/settingsIndex.ts).
 */
export function SettingsScreen({ at }: { at?: string } = {}) {
  const contentWidth = useContentMax(COLUMN.form);
  const c = useColors();
  const footerText = { color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4 };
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
  // Scrolled to `at` once, when that group is laid out.
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrolledTo = useRef<string | null>(null);
  const anchor = (group: string) => ({
    onLayout: (e: { nativeEvent: { layout: { y: number } } }) => {
      if (group !== at || scrolledTo.current === at) return;
      scrolledTo.current = at;
      scroller.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - space.lg), animated: false });
    },
  });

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
      setMoveNote(failureText("Couldn't move your songs.", e));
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
      // The settings as they are now: another output's delay may have been nudged while this measured.
      await updateSettings((now) => ({ extraDelay: { ...now.extraDelay, [result.output]: result.extra } }));
      setMeasureNote(`${OUTPUT_LABEL[result.output]}: new recordings are moved back by ${Math.round(result.measured * 1000)} ms.`);
    } catch (e) {
      setMeasureNote(failureText("Couldn't measure.", e));
    } finally {
      setMeasuring(false);
    }
  }

  const nudge = (kind: OutputKind, by: number) =>
    void updateSettings((now) => ({ extraDelay: { ...now.extraDelay, [kind]: Math.round((now.extraDelay[kind] + by) * 1000) / 1000 } }));

  // A control laid out inside a Group's card rather than as a Row.
  const inset = { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm };

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Settings" column={COLUMN.form} />
      <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <Group title="Appearance" {...anchor('Appearance')} footer="Automatic follows the phone's light or dark setting.">
          <View style={inset}>
            <Text style={{ color: c.ink, fontSize: size.body }}>Light or dark</Text>
            <Segmented options={THEME_CHOICES} value={settings.appearance.theme} onChange={(theme) => void updateSettings((now) => ({ appearance: { ...now.appearance, theme } }))} />
          </View>
          <Row title="Font and text size" onPress={() => router.push('/font')}>
            <Text style={{ color: c.inkSoft, fontSize: size.body }}>{settings.appearance.randomFont ? 'Random' : fontOption(settings.appearance.font).label}</Text>
          </Row>
        </Group>

        <Group
          {...anchor('Where songs are kept')}
          title="Where songs are kept"
          footer={
            <>
              <Text style={footerText}>
                {!storage
                  ? 'Opening your songs…'
                  : !storage.iCloudAvailable
                    ? "iCloud Drive isn't available on this device, so songs are kept on it. To use iCloud Drive, sign in to iCloud and turn on iCloud Drive in the Settings app."
                    : storage.location === 'icloud'
                      ? 'Your songs are in iCloud Drive, in the Tinpan folder, so they show up on your Mac too. You can open the recordings in the Files app or Finder.'
                      : 'Your songs are only on this device. Turn this on to see them on your Mac and keep a copy in iCloud.'}
              </Text>
              {moveNote ? <Text style={[footerText, { color: c.ink }]}>{moveNote}</Text> : null}
            </>
          }
        >
          <Row title="Keep songs in iCloud Drive">
            <Switch
              value={storage?.location === 'icloud'}
              disabled={moving || !storage?.iCloudAvailable}
              onValueChange={(on) => {
                if (on || Platform.OS === 'web') return void toggleICloud(on);
                // Taking songs out of iCloud Drive takes them off every other device too: say so first.
                Alert.alert(
                  'Keep songs only on this device?',
                  "They'll be moved out of iCloud Drive, so your Mac and other devices won't have them anymore. Songs not downloaded yet are downloaded first, which can take a while.",
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Move to this device', onPress: () => void toggleICloud(false) },
                  ],
                );
              }}
              accessibilityLabel="Keep songs in iCloud Drive"
            />
          </Row>
        </Group>

        <Group title="Metronome" {...anchor('Metronome')} footer="The count-in plays even with the metronome off. Both need the song's tempo. Set one in Song details.">
          <Row title="Click while playing and recording">
            <Switch value={settings.metronome} onValueChange={(metronome) => void updateSettings({ metronome })} accessibilityLabel="Metronome" />
          </Row>
          <View style={inset}>
            <Text style={{ color: c.ink, fontSize: size.body }}>Count-in before recording</Text>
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
          <View style={[inset, { gap: space.xs }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ color: c.ink, fontSize: size.body }}>Click volume</Text>
              <TypedValue
                label="Click volume"
                unit="%"
                shown={`${Math.round(clickVolume * 100)}%`}
                initial={String(Math.round(clickVolume * 100))}
                onCommit={(percent) => {
                  const v = Math.round(clampTyped(percent, 0, 100)) / 100;
                  setClickVolume(v);
                  void updateSettings({ clickVolume: v });
                }}
              />
            </View>
            <Slider label="Click volume" value={clickVolume} resetTo={DEFAULT_SETTINGS.clickVolume} onChange={setClickVolume} onDone={(v) => void updateSettings({ clickVolume: v })} />
          </View>
        </Group>

        <View {...anchor('Recording')}>
          <RecordingGroup />
        </View>

        <Group
          {...anchor('Hearing yourself')}
          title="Hearing yourself"
          footer="Only with wired headphones. Bluetooth headphones play it back too late to sing along to, and on the speaker the microphone would hear itself."
        >
          <Row title="Hear the microphone in headphones while recording">
            <Switch value={settings.monitor} onValueChange={(monitor) => void updateSettings({ monitor })} accessibilityLabel="Hear the microphone while recording" />
          </Row>
        </Group>

        <Group
          {...anchor('Lining up new recordings')}
          title="Lining up new recordings"
          footer={
            <>
              <Text style={footerText}>
                Sound takes a moment to reach your ears and come back through the microphone, so a new recording is moved back to line up with the others.
                Bluetooth headphones add the most. Measure it once for each kind of headphones you use.
              </Text>
              <Text style={footerText}>
                Measuring plays eight clicks and listens for them. Use a quiet spot with the volume up. With headphones, hold one right next to the bottom of the phone.
              </Text>
            </>
          }
        >
          {route ? (
            <Row title="Sound is going to" subtitle={`The phone reports ${Math.round((route.inputLatency + route.outputLatency) * 1000)} ms.`}>
              <Text style={{ color: c.inkSoft, fontSize: size.body }}>{OUTPUT_LABEL[route.output]}</Text>
            </Row>
          ) : null}
          <View style={[inset, { paddingVertical: space.md }]}>
            <Button title="Measure" icon="waveform" kind="primary" busy={measuring} disabled={!SongAudio} onPress={() => void measure()} />
            {measureNote ? <Body>{measureNote}</Body> : null}
          </View>
        </Group>

        <Group footer="If a new recording still sounds late, add a little; if it sounds early, take some away. A single clip can also be moved on the Tracks tab.">
          {(Object.keys(OUTPUT_LABEL) as OutputKind[]).map((kind) => (
            <Row key={kind} title={OUTPUT_LABEL[kind]} subtitle={`${ms(settings.extraDelay[kind])} on top of what the phone reports`}>
              <Stepper
                compact
                buttons={[
                  { title: '−5', label: `${OUTPUT_LABEL[kind]}: 5 milliseconds less`, onPress: () => nudge(kind, -0.005) },
                  { title: '+5', label: `${OUTPUT_LABEL[kind]}: 5 milliseconds more`, onPress: () => nudge(kind, 0.005) },
                ]}
              />
            </Row>
          ))}
        </Group>

        <Group title="Apple Music" {...anchor('Apple Music')} footer="Finding a cover's original sends the song's title and artist to Apple. Playing it needs an Apple Music subscription. Nothing is sent while this is off.">
          <Row title="Find and play originals on Apple Music">
            <Switch value={settings.appleMusic} onValueChange={(appleMusic) => void updateSettings({ appleMusic })} accessibilityLabel="Find and play originals on Apple Music" />
          </Row>
        </Group>

        <Group>
          <Row title="How Tinpan works" subtitle="From an idea to a shared mix" icon="questionmark.circle" fallback="?" onPress={() => router.push('/walkthrough')} />
          <Row title="Recently Deleted" icon="trash" fallback="🗑" onPress={() => router.push('/deleted')} />
        </Group>
      </ScrollView>
    </View>
  );
}
