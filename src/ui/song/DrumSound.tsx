import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STANDARD_NOTE, noteOf } from '../../core/drumRows';
import { hasOwnSamples, withoutSamples } from '../../core/drumKits';
import { movedBassLine, separate808, setDrumInstrument, setTinpanKit, strandedBass } from '../../core/drumTracks';
import { newId } from '../../core/id';
import { asInstrument, instrumentOf, KIT_NAME, pickedNow, soundNameOf } from '../../core/instruments';
import { COLUMN } from '../../core/layout';
import { samePlugin } from '../../core/plugins';
import type { Song, Track, TrackPlugin } from '../../core/types';
import { playDrum } from '../../state/drumAudio';
import { keyDown, keyUp } from '../../state/keysSound';
import type { Storage } from '../../state/storage';
import { keysReady, usePlayKeys } from '../../state/usePlayKeys';
import type { Change } from '../../state/useSong';
import { Body, Button, Label, tap } from '../kit';
import { PickPill } from '../MenuPill';
import { SheetHeader } from '../SheetHeader';
import { SheetModal } from '../SheetModal';
import { DrumKitList } from './DrumKitList';
import { InstrumentControls } from './InstrumentControls';
import { usePresetHeard } from './usePresetHeard';
import { InstrumentList, SoundChoice, SoundList } from './VoicePicker';
import { size, space, useColors, useContentMax } from '../theme';

/** How hard and how long the snare is played when a sound is tapped. */
const TRY_VELOCITY = 110;
const TRY_MS = 300;

/**
 * What a Drums track's beats play on: Tinpan's own kit, or drums from another app, from the list a Keys track's
 * sound is picked from (VoicePicker.tsx). `pill` says which and opens the list, `more` is the app's own presets and
 * controls (in the list too, under the app) and what became of the 808 (null on Tinpan's kit). Picking an app moves the 808 to a track of its own
 * (src/core/drumTracks.ts `setDrumInstrument`), which it says.
 */
export function useDrumKit({ song, storage, track, change, disabled }: { song: Song; storage: Storage | null; track: Track; change: Change; disabled: boolean }): { pill: React.ReactNode; more: React.ReactNode } {
  // Where the 808 went, until the editor closes.
  const [told, setTold] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const instrument = instrumentOf(track);
  const stranded = !!track.drums && strandedBass(track.drums);
  const name = soundNameOf(track);
  const pill = (
    <>
      <PickPill text={name} label={`Sound: ${name}. Pick another.`} disabled={disabled} onPress={() => setOpen(true)} />
      <SheetModal visible={open} onClose={() => setOpen(false)}>
        <DrumSoundSheet
          song={song}
          storage={storage}
          track={track}
          quiet={disabled}
          change={change}
          // Back from another app's drums the track's own sounds are kept; already on the kit, this drops them.
          onKit={() => change((s) => (s.tracks.find((t) => t.id === track.id)?.drums?.instrument?.on ? setTinpanKit(s, track.id, new Date()) : withoutSamples(s, track.id, new Date())), { now: true })}
          onBackToKit={() => change((s) => setTinpanKit(s, track.id, new Date()), { now: true })}
          onApp={(picked) => {
            const moved = setDrumInstrument(song, track.id, picked, new Date()).bassTrack;
            change((s) => setDrumInstrument(s, track.id, picked, new Date()).song, { now: true });
            if (moved) setTold(movedBassLine(moved));
          }}
          onClose={() => setOpen(false)}
        />
      </SheetModal>
    </>
  );
  const more =
    told || instrument || stranded ? (
      <View style={{ gap: space.md }}>
        {told ? <Body style={{ fontSize: size.small }}>{told}</Body> : null}
        {instrument ? <InstrumentControls key={instrument.id} song={song} storage={storage} track={track} instrument={instrument} change={change} disabled={disabled} /> : null}
        {stranded ? (
          <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
            <Body soft style={{ fontSize: size.small }}>{`This track has 808 notes, which ${instrument?.name ?? 'the app'} doesn't play.`}</Body>
            <Button
              title="Move the 808 to its own track"
              small
              disabled={disabled}
              onPress={() => {
                const made = separate808(song, track.id, new Date())?.track.name;
                change((s) => separate808(s, track.id, new Date())?.song ?? s, { now: true });
                if (made) setTold(movedBassLine(made));
              }}
            />
          </View>
        ) : null}
      </View>
    ) : null;
  return { pill, more };
}

/** The list. Tapping a sound picks it and plays a snare on it. */
function DrumSoundSheet({ song, storage, track, quiet, change, onKit, onBackToKit, onApp, onClose }: { song: Song; storage: Storage | null; track: Track; quiet: boolean; change: Change; onKit: () => void; onBackToKit: () => void; onApp: (instrument: TrackPlugin) => void; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const [chosen, setChosen] = useState<TrackPlugin | null>(instrumentOf(track));
  const picked = pickedNow(chosen, instrumentOf(track));
  // Counted, so tapping the sound already picked plays it again.
  const [taps, setTaps] = useState(0);
  usePlayKeys(song, storage, track.id, { voice: null, instrument: picked }, 'asMixed');
  usePresetHeard(picked, () => setTaps((n) => n + 1));
  const note = track.drums ? noteOf(track.drums, 'snare') : STANDARD_NOTE.snare;
  const now = useRef({ quiet, picked });
  now.current = { quiet, picked };

  // After `usePlayKeys`, whose own effect has asked for the new sound by the time this waits for it.
  useEffect(() => {
    if (taps === 0 || now.current.quiet) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    void keysReady().then((ready) => {
      // Another sound was tapped, or the list closed, while this one was being opened.
      if (!live || !ready) return;
      if (!now.current.picked) return void playDrum('snare').catch(() => undefined);
      keyDown(note, TRY_VELOCITY);
      timer = setTimeout(() => {
        timer = null;
        keyUp(note);
      }, TRY_MS);
    });
    return () => {
      live = false;
      if (!timer) return;
      clearTimeout(timer);
      keyUp(note);
    };
  }, [taps]);

  return (
    <>
      <SheetHeader title="Sound" onDone={onClose} />
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <View style={{ gap: space.sm }}>
          <Label>Tinpan</Label>
          <SoundList>
            <SoundChoice
              name={KIT_NAME}
              detail="Tinpan's own drum machine sounds, with the 808"
              on={!picked && !(track.drums && hasOwnSamples(track.drums))}
              last
              onPress={() => {
                tap();
                setChosen(null);
                setTaps((n) => n + 1);
                if (picked || (track.drums && hasOwnSamples(track.drums))) onKit();
              }}
            />
          </SoundList>
        </View>
        <DrumKitList
          song={song}
          storage={storage}
          track={track}
          change={change}
          quiet={quiet}
          onPicked={() => {
            if (!picked) return;
            setChosen(null);
            onBackToKit();
          }}
        />
        <InstrumentList
          picked={picked}
          controls={(instrument) => <InstrumentControls key={instrument.id} song={song} storage={storage} track={track} instrument={instrument} change={change} disabled={quiet} />}
          onPick={(info) => {
            tap();
            const again = picked && samePlugin(picked, info);
            const instrument = again ? picked : asInstrument(info, track.drums?.instrument, newId());
            setChosen(instrument);
            setTaps((n) => n + 1);
            if (!again) onApp(instrument);
          }}
        />
        <Body soft>Pick an app with drum sounds. Its drums play each row's usual note, and you can change a row's note by tapping its name.</Body>
      </ScrollView>
    </>
  );
}
