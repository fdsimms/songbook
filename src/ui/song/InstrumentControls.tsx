import React, { useEffect, useRef, useState } from 'react';
import { editInstrument, instrumentNotice, keysSoundOf } from '../../core/instruments';
import { pluginStatus } from '../../core/plugins';
import { drumPlan } from '../../core/drums';
import { noteOf } from '../../core/drumRows';
import type { Note, Song, Track, TrackPlugin } from '../../core/types';
import { startAudition } from '../../state/audition';
import { deviceName, pluginsUnavailable, useInstalledPlugins, usePluginFailure } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import { keysReady, usePlayKeys } from '../../state/usePlayKeys';
import type { Change } from '../../state/useSong';
import { Body } from '../kit';
import { PluginControls, PluginNotice } from './PluginControls';
import { size } from '../theme';

/**
 * Under a Keys or Drums track's Sound, and under it in the list the sound is picked from (VoicePicker.tsx), while it plays
 * on an instrument from another app (src/core/instruments.ts): why it
 * can't be used here, or its presets and its own controls. While the controls are open the live keys are open
 * on the same instrument, so its Play (the track's notes, over and over) and a MIDI keyboard sound as it's
 * changed.
 */
export function InstrumentControls({ song, storage, track, instrument, change, disabled }: { song: Song; storage: Storage | null; track: Track; instrument: TrackPlugin; change: Change; disabled: boolean }) {
  const installed = useInstalledPlugins();
  const failure = usePluginFailure(track.id, instrument.id);
  const status = pluginStatus(instrument, installed, failure, false);
  const [held, setHeld] = useState(false);
  const onKeys = useRef<(() => void) | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const quiet = () => {
    stop.current?.();
    stop.current = null;
  };
  // The panel going away with the controls open (another track picked on a Mac) stops what they play.
  useEffect(() => quiet, []);

  const unavailable = pluginsUnavailable();
  if (unavailable) return <Body soft style={{ fontSize: size.small }}>{unavailable}</Body>;
  const notice = instrumentNotice(instrument, status, deviceName(), track.drums ? 'beats' : 'notes');
  return (
    <>
      {notice ? <PluginNotice text={notice} /> : null}
      <PluginControls
        songId={song.id}
        homeId={track.id}
        plugin={instrument}
        status={status}
        storage={storage}
        edit={(fn) => change((s) => editInstrument(s, track.id, (now) => (now?.id === instrument.id ? fn([now])[0] : now), new Date()))}
        onSheet={(action) => {
          quiet();
          if (action === 'play') stop.current = startAudition(playedNotes(song, track));
        }}
        beforeControls={() =>
          new Promise((resolve) => {
            onKeys.current = resolve;
            setHeld(true);
          })
        }
        afterControls={() => {
          quiet();
          setHeld(false);
        }}
        disabled={disabled}
      />
      {held ? <HeldKeys song={song} storage={storage} track={track} onOpen={() => onKeys.current?.()} /> : null}
    </>
  );
}

/** What Play plays while the controls are open: a Keys track's notes, or a Drums track's hits (a kick, while it has none). */
function playedNotes(song: Song, track: Track): readonly Note[] {
  if (!track.drums) return track.notes?.notes ?? [];
  const notes = drumPlan(song, track)?.notes ?? [];
  return notes.length > 0 ? notes : [{ id: '', pitch: noteOf(track.drums, 'kick'), start: 0, length: 0.2, velocity: 110 }];
}

/** Keeps the live keys open on the track while it's rendered, and says when they are. */
function HeldKeys({ song, storage, track, onOpen }: { song: Song; storage: Storage | null; track: Track; onOpen: () => void }) {
  usePlayKeys(song, storage, track.id, keysSoundOf(track), track.drums ? 'asMixed' : 'always');
  // After `usePlayKeys`, whose own effect has asked for the keys by the time this waits for them.
  useEffect(() => {
    void keysReady().then(onOpen);
  }, []);
  return null;
}
