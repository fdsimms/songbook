import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { artworkAt } from '../../core/original';
import { editSong } from '../../core/song';
import { formatTenths } from '../../core/timeline';
import type { Song, StreamReference } from '../../core/types';
import { useApp } from '../../state/AppState';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { Body, Button, Card, Label, NudgeRow, PanelHeader, Segmented, Slider } from '../kit';
import { OriginalArt } from '../OriginalArt';
import { size, space, useColors, weight } from '../theme';
import { FindSheet } from './OriginalRecording';

/** Asks before turning Apple Music on (it reaches Apple), then calls `then`. The same question wherever it's needed, so nobody is sent to Settings for it. */
export function useAskAppleMusic() {
  const { updateSettings } = useApp();
  return (then: () => void) =>
    Alert.alert('Use Apple Music?', 'Finding a reference sends what you search for to Apple, and playing it uses your Apple Music subscription. You can turn this off in Settings.', [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Use Apple Music',
        onPress: () => {
          void updateSettings({ appleMusic: true });
          then();
        },
      },
    ]);
}

/** Finding a song on Apple Music to compare the mix with: the button, and the search it opens. */
export function useFindStreamReference(change: Change) {
  const { settings } = useApp();
  const askAppleMusic = useAskAppleMusic();
  const [finding, setFinding] = useState(false);
  // Reaching Apple waits for the switch in Settings (CLAUDE.md, Architecture).
  function find() {
    if (settings.appleMusic) return setFinding(true);
    askAppleMusic(() => setFinding(true));
  }
  const sheet = (
    <FindSheet
      open={finding}
      initial=""
      title="Find a reference"
      action="Use"
      onClose={() => setFinding(false)}
      onPick={(picked) => {
        setFinding(false);
        change((s) => editSong(s, { streamReference: { ...picked, mineAt: 0, theirsAt: 0 } }, new Date()), { now: true });
      }}
    />
  );
  return { find, sheet };
}

/** Comparing with a reference on Apple Music: the switch between the two, and where they line up. */
export function StreamReferencePanel({ reference, change, transport, disabled, onDone }: { reference: StreamReference; change: Change; transport: Transport; disabled: boolean; onDone: () => void }) {
  const c = useColors();
  const { settings } = useApp();
  const { stream } = transport;
  const { find, sheet } = useFindStreamReference(change);
  const askAppleMusic = useAskAppleMusic();
  const [dragging, setDragging] = useState<number | null>(null);
  const set = (changes: Partial<StreamReference>) => change((s: Song) => (s.streamReference ? editSong(s, { streamReference: { ...s.streamReference, ...changes } }, new Date()) : s), { now: true });
  const theirs = dragging ?? stream.position;
  const nudge = (by: number) => set({ theirsAt: Math.max(0, Math.round((reference.theirsAt + by) * 10) / 10) });
  const canPlay = stream.available && settings.appleMusic;

  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Compare with a reference" onClose={onDone} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <OriginalArt uri={artworkAt(reference.artwork, 168)} side={56} />
        <View style={{ flex: 1, gap: space.xxs }}>
          <Text numberOfLines={2} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.bold }}>
            {reference.title}
          </Text>
          {reference.artist ? (
            <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
              {reference.artist}
            </Text>
          ) : null}
        </View>
      </View>
      {canPlay ? (
        <>
          <Segmented
            options={[
              { value: 'mix', label: 'Your mix' },
              { value: 'reference', label: 'Reference' },
            ]}
            value={stream.playing ? 'reference' : 'mix'}
            onChange={(h) => {
              if ((h === 'reference') !== stream.playing) void stream.flip();
            }}
          />
          {stream.playing ? <Button title="Pause the reference" icon="pause.fill" kind="secondary" onPress={stream.pause} /> : null}
        </>
      ) : (
        <>
          <Body soft>{stream.available ? 'Playing this reference uses Apple Music, which is off.' : 'Playing from Apple Music works in the iPhone and Mac app.'}</Body>
          {stream.available ? (
            <View style={{ flexDirection: 'row' }}>
              <Button title="Use Apple Music" kind="primary" onPress={() => askAppleMusic(() => {})} />
            </View>
          ) : null}
        </>
      )}
      <View style={{ gap: space.sm }}>
        <Label>Line them up</Label>
        <Body soft>Pick the same moment in both, like the first beat of the chorus. Switching keeps them together from there.</Body>
        <Body>{`In your mix: ${formatTenths(reference.mineAt)}`}</Body>
        <View style={{ flexDirection: 'row' }}>
          <Button title={`Use the playhead (${formatTenths(Math.max(0, transport.position))})`} small kind="secondary" disabled={stream.playing} onPress={() => set({ mineAt: Math.max(0, transport.position) })} />
        </View>
        <Body>{`In the reference: ${formatTenths(reference.theirsAt)}`}</Body>
        {canPlay ? (
          <>
            {stream.duration > 0 ? (
              <Slider
                value={theirs}
                max={stream.duration}
                label="Position in the reference"
                onChange={setDragging}
                onDone={(v) => {
                  setDragging(null);
                  void stream.seek(v);
                }}
              />
            ) : null}
            <View style={{ flexDirection: 'row' }}>
              <Button title={`Use where the reference is (${formatTenths(theirs)})`} small kind="secondary" onPress={() => set({ theirsAt: theirs })} />
            </View>
          </>
        ) : null}
        <NudgeRow
          label="Move the reference"
          value={formatTenths(reference.theirsAt)}
          buttons={[
            { title: '−0.1 s', label: 'Reference a tenth of a second earlier', onPress: () => nudge(-0.1) },
            { title: '+0.1 s', label: 'Reference a tenth of a second later', onPress: () => nudge(0.1) },
          ]}
        />
      </View>
      <Body soft>Same loudness and How loud each pitch is only work with a song file, not a song from Apple Music.</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Change" disabled={disabled} onPress={find} />
        <Button title="Remove" kind="danger" accessibilityLabel="Remove the Apple Music reference" disabled={disabled} onPress={() => change((s) => editSong(s, { streamReference: undefined }, new Date()), { now: true })} />
      </View>
      {sheet}
    </Card>
  );
}
