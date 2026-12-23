import { useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { SongAudio } from '../../../modules/song-audio';
import { recordingDelay } from '../../core/timeline';
import { failureText } from '../../core/failure';
import { DEFAULT_SETTINGS } from '../../core/library';
import { fontOption, THEME_CHOICES } from '../../core/appearance';
import { MARK_BACK_CHOICES } from '../../core/marks';
import { useApp } from '../../state/AppState';
import { measureRecordingDelay } from '../../state/measure';
import { clampTyped } from '../../core/typedValue';
import { Body, Button, Group, Row, Segmented, Slider, Switch, usePageEnd } from '../kit';
import { HelpGroup } from '../TermHelp';
import { TypedValue } from '../TypedValue';
import { RecordingGroup } from '../RecordingGroup';
import { SharingGroup } from '../SharingGroup';
import { useRoute } from './DelaySettings';
import { outputLabel } from '../../core/output';
import { ScreenHeader } from '../ScreenHeader';
import { size, space, useColors, useContentMax } from '../theme';

/**
 * Recording, the recording delay, the metronome, sharing, where songs are kept, Apple Music and how the app looks (this device only).
 * Audio comes first: it's what someone setting up to record comes here for.
 * `at` is a group's title to scroll to, from a search result (src/core/settingsIndex.ts).
 */
/** The ways to place a mark made while recording, for the Segmented control (its values are strings). */
const MARK_BACK_OPTIONS = MARK_BACK_CHOICES.map((n) => ({ value: String(n), label: n === 0 ? 'At the tap' : `${n} seconds` }));

export function SettingsScreen({ at }: { at?: string } = {}) {
  const pageEnd = usePageEnd();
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
  const route = useRoute();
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
      setMeasureNote(`${outputLabel(result.output)}: new recordings are moved back by ${Math.round(result.measured * 1000)} ms.`);
    } catch (e) {
      setMeasureNote(failureText("Couldn't measure.", e));
    } finally {
      setMeasuring(false);
    }
  }

  // A control laid out inside a Group's card rather than as a Row.
  const inset = { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm };

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Settings" column={COLUMN.form} />
      <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: pageEnd, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <View {...anchor('Recording')}>
          <RecordingGroup />
        </View>

        <HelpGroup
          {...anchor('Recording delay')}
          title="Recording delay"
          help={{ name: 'Recording delay', text: 'New recordings are moved back to line up with what you heard. Measuring plays eight clicks and listens for them: use a quiet spot with the volume up, and hold headphones right next to the bottom of the phone.' }}
          footer="Measure once for each kind of headphones you use."
        >
          <Row title={route ? outputLabel(route.output) : 'Measure the delay'} subtitle={route ? `Moved back by ${Math.round(recordingDelay(route, settings) * 1000)} ms` : undefined}>
            <Button title="Measure" small busy={measuring} disabled={!SongAudio} accessibilityLabel="Measure the recording delay" onPress={() => void measure()} />
          </Row>
          {measureNote ? (
            <View style={inset}>
              <Body>{measureNote}</Body>
            </View>
          ) : null}
          <Row title="Adjust by hand" onPress={() => router.push('/delay')} />
        </HelpGroup>

        <HelpGroup title="Metronome" {...anchor('Metronome')} help={{ name: 'Metronome', text: "The count-in plays even with the metronome off. Both need the song's tempo. Set one in Song details. A song can also have its own count-in there." }}>
          <Row title="Click while playing and recording">
            <Switch value={settings.metronome} onValueChange={(metronome) => void updateSettings({ metronome })} accessibilityLabel="Metronome" />
          </Row>
          <View style={inset}>
            <Text style={{ color: c.ink, fontSize: size.body }}>Count-in</Text>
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
        </HelpGroup>

        <SharingGroup {...anchor('Sharing')} />

        <HelpGroup
          {...anchor('Songs')}
          title="Songs"
          help={{ name: 'Keep songs in iCloud Drive', text: 'Your songs are in iCloud Drive, in the Tinpan folder, so they show up on your Mac too. You can open the recordings in the Files app or Finder.' }}
          footer={
            <>
              <Text style={footerText}>
                {!storage
                  ? 'Opening your songs…'
                  : !storage.iCloudAvailable
                    ? "iCloud Drive isn't available on this device, so songs are kept on it. To use iCloud Drive, sign in to iCloud and turn on iCloud Drive in the Settings app."
                    : storage.location === 'icloud'
                      ? 'Your songs are in iCloud Drive.'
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
          <Row title="Recently Deleted" onPress={() => router.push('/deleted')} />
        </HelpGroup>

        <Group title="Apple Music" {...anchor('Apple Music')} footer="Sends the song's title and artist to Apple. Playing an original needs an Apple Music subscription. Nothing is sent while this is off.">
          <Row title="Find and play originals">
            <Switch value={settings.appleMusic} onValueChange={(appleMusic) => void updateSettings({ appleMusic })} accessibilityLabel="Find and play originals on Apple Music" />
          </Row>
        </Group>

        <Group title="Find plugins" {...anchor('Find plugins')} footer="Find plugins lists a few effect apps, and Find instruments a few instruments. Tapping View opens the app's page in the App Store, which connects to Apple. Nothing is opened while this is off.">
          <Row title="Show App Store pages">
            <Switch value={settings.findPlugins} onValueChange={(findPlugins) => void updateSettings({ findPlugins })} accessibilityLabel="Show App Store pages" />
          </Row>
        </Group>

        <HelpGroup title="Undo" {...anchor('Undo')} help={{ name: 'Undo', text: 'Shake the phone on a song to undo or redo its last change. It asks first, and only while nothing is playing or recording. Tap with two fingers to undo, or three fingers to redo. That works anywhere on the song except on the drum pads and the keyboard, or while recording. A message lets you reverse it.' }}>
          <Row title="Shake to undo">
            <Switch value={settings.shakeToUndo} onValueChange={(shakeToUndo) => void updateSettings({ shakeToUndo })} accessibilityLabel="Shake to undo" />
          </Row>
          <Row title="Tap to undo">
            <Switch value={settings.tapToUndo} onValueChange={(tapToUndo) => void updateSettings({ tapToUndo })} accessibilityLabel="Tap to undo" />
          </Row>
        </HelpGroup>

        <Group title="Scrubbing" {...anchor('Scrubbing')} footer="While a song plays, dragging along the ruler plays the part under your finger. It plays on from where you let go.">
          <Row title="Scrub to hear">
            <Switch value={settings.scrubToHear} onValueChange={(scrubToHear) => void updateSettings({ scrubToHear })} accessibilityLabel="Scrub to hear" />
          </Row>
        </Group>

        <Group title="Marks" {...anchor('Marks')} footer="Marks tapped while recording are put this far back, since a moment is tapped after it is heard.">
          <View style={inset}>
            <Text style={{ color: c.ink, fontSize: size.body }}>Mark this far before the tap</Text>
            <Segmented options={MARK_BACK_OPTIONS} value={String(settings.markBackUp)} onChange={(v) => void updateSettings({ markBackUp: Number(v) })} />
          </View>
        </Group>

        <Group title="Appearance" {...anchor('Appearance')}>
          <View style={inset}>
            <Text style={{ color: c.ink, fontSize: size.body }}>Light or dark</Text>
            <Segmented options={THEME_CHOICES} value={settings.appearance.theme} onChange={(theme) => void updateSettings((now) => ({ appearance: { ...now.appearance, theme } }))} />
          </View>
          <Row title="Font and text size" onPress={() => router.push('/font')}>
            <Text style={{ color: c.inkSoft, fontSize: size.body }}>{settings.appearance.randomFont ? 'Random' : fontOption(settings.appearance.font).label}</Text>
          </Row>
        </Group>

        <Group>
          <Row title="How Tinpan works" subtitle="From an idea to a shared mix" icon="questionmark.circle" fallback="?" onPress={() => router.push('/walkthrough')} />
        </Group>
      </ScrollView>
    </View>
  );
}
