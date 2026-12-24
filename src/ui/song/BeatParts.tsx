import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { swingControls } from '../../core/beatParts';
import { DRUM_SOUND_LABEL } from '../../core/drumRows';
import { MAX_BEAT_BARS, OTHER_BARS, bassRow, bassSoundOf, editBassSound, rollsOf, rowOf, rowValues, setBass, setRoll, setVelocity, velocityOf } from '../../core/drums';
import { failureText } from '../../core/failure';
import type { DrumSound } from '../../core/types';
import { playBass } from '../../state/drumAudio';
import { Body, Button, Notice, pressDim, tap } from '../kit';
import type { MenuItem } from '../menu';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { BassLane } from './BassLane';
import { BassSoundRow } from './BassSoundRow';
import { BeatboxPanel } from './BeatboxPanel';
import { BeatGrid, beatName } from './BeatGrid';
import { DrumPads } from './DrumPads';
import { DrumRowPanel } from './DrumRowPanel';
import { DrumStrip } from './DrumStrip';
import { Dial, PlainInk, useCardControls } from './EffectCardParts';
import { HitStrip } from './HitStrip';
import { SetTempo } from './SetTempo';
import type { Beat } from './useBeat';

/** The pieces of the beat editor (useBeat.ts) that a phone's layout (BeatPanel.tsx) and the drawer's (BeatTab.tsx) share. */

/** What's in the middle: the steps with the 808 under them, the pads, or beatboxing. `rowH`, `toggles` and `padH` are what the layout has room for; `settings` goes right under the steps. */
export function BeatStage({ beat: b, rowH, toggles, padsAcross, padH, settings }: { beat: Beat; rowH?: number; toggles?: boolean; padsAcross: number; padH: number; settings?: React.ReactNode }) {
  const [hearFailed, setHearFailed] = useState<string | null>(null);
  const { song, track, transport, n, color, disabled } = b;
  const recording = transport.mode === 'recording';
  const inPart = b.shownPart.key === OTHER_BARS ? null : b.shownPart.name;
  if (b.view === 'beatbox')
    return <BeatboxPanel song={song} track={track} beatKey={b.shownPart.key} partName={inPart} color={color} change={b.change} transport={transport} disabled={disabled || !!b.refusal} onShowPart={b.showPart} />;
  if (b.view === 'pads')
    return (
      <View style={{ gap: space.md }}>
        {b.hands.failed ? <Notice text={b.hands.failed} /> : null}
        {/* Not `disabled`, which is set while the song plays: the pads are for tapping a beat in while it does. */}
        <DrumPads rows={b.rows} color={color} playing={b.hands} songPlaying={transport.mode === 'playing' && transport.playingTakeId === null} app={b.app} across={padsAcross} height={padH} disabled={recording || !!b.refusal} />
      </View>
    );
  if (b.noFill)
    return (
      <View style={{ gap: space.md, alignItems: 'flex-start' }}>
        <Body soft style={{ fontSize: size.small }}>
          {inPart ? `No fill yet. A fill plays instead of the main beat in the last bar of the ${inPart}.` : 'No fill yet. A fill plays instead of the main beat in the last bar before each part.'}
        </Body>
        <Button title="Add a fill" icon="plus" disabled={disabled} onPress={b.addFill} />
      </View>
    );
  const failed = hearFailed ?? b.hands.failed;
  return (
    <View style={{ gap: space.lg }}>
      <BeatGrid
        beat={b}
        rowH={rowH}
        toggles={toggles}
        under={(layout) => (
          <>
            {failed ? <Notice text={failed} /> : null}
            {settings}
            {b.app ? null : (
              <BassLane
                row={bassRow(b.steps, n)}
                songKey={song.key}
                layout={layout}
                color={color}
                marker={b.marker}
                disabled={disabled}
                onSet={(step, note) => b.editSteps((st) => setBass(st, step, note, n))}
                onHear={(note) => {
                  // Heard over the song too, but not into a recording, where the microphone would take it in from the speaker.
                  if (recording) return;
                  setHearFailed(null);
                  playBass(song.key, note, bassSoundOf(b.drums).drive).catch((e) => setHearFailed(failureText("Couldn't play the 808.", e)));
                }}
              />
            )}
          </>
        )}
      />
      {b.app ? null : <BassSoundRow sound={bassSoundOf(b.drums)} disabled={disabled} onChange={(patch) => b.change((s) => editBassSound(s, track.id, patch, new Date()), { now: true })} />}
    </View>
  );
}

/** The settings of the row whose name was tapped, or of the hit that was held: null while neither is open. */
export function beatSettings(b: Beat): React.ReactNode {
  const { hit, n, disabled } = b;
  if (b.view !== 'grid') return null;
  if (hit && rowOf(b.steps, hit.sound, n)[hit.step] > 0)
    return (
      <HitStrip
        sound={hit.sound}
        step={hit.step}
        beatName={beatName(hit.step, b.starts)}
        velocity={velocityOf(rowValues(b.steps, hit.sound, n)[hit.step])}
        roll={rollsOf(b.steps, hit.sound, n)[hit.step]}
        disabled={disabled}
        onVelocity={(velocity) => {
          b.editSteps((st) => setVelocity(st, hit.sound, hit.step, velocity, n));
          b.hands.hear(hit.sound, velocity);
        }}
        onRoll={(roll) => b.editSteps((st) => setRoll(st, hit.sound, hit.step, roll, n))}
        onClose={b.closeHit}
      />
    );
  if (b.row) return <DrumRowPanel key={b.row} song={b.song} track={b.track} sound={b.row} change={b.change} playing={b.hands} disabled={disabled} onClose={b.closeRow} onTold={b.setTold} />;
  return null;
}

/** The beat's swing as a knob, its words beside it (`beside`) or under it. */
export function SwingKnob({ beat: b, diameter, beside }: { beat: Beat; diameter: number; beside?: boolean }) {
  const turns = useCardControls(b.beat.swing, swingControls, (swing) => b.edit((x) => ({ ...x, swing })));
  const knob = turns.controls.knobs[0]!;
  return (
    <PlainInk tone={b.color}>
      <View pointerEvents={b.disabled ? 'none' : 'auto'} style={{ opacity: b.disabled ? dim.disabled : 1, flexDirection: beside ? undefined : 'row' }}>
        <Dial knob={knob} of={b.shownPart.title} turns={turns} diameter={diameter} beside={beside} />
      </View>
    </PlainInk>
  );
}

/** The beat's bars and a button that adds one, and on a phone its fill: the one shown is in the track's color. */
export function BarPills({ beat: b, fill }: { beat: Beat; fill?: boolean }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
      {b.bars.map((_, i) => (
        <Pill key={i} title={`Bar ${i + 1}`} on={b.part === 'beat' && i === b.bar} color={b.color} onPress={() => b.pickBar(i)} />
      ))}
      {b.bars.length < MAX_BEAT_BARS ? <Pill title="+" label={`Add a bar, a copy of bar ${b.bar + 1}`} disabled={b.disabled} onPress={b.addBar} /> : null}
      {fill ? <Pill title="Fill" label="Fill for last bar" on={b.part === 'fill'} color={b.color} onPress={b.pickFill} /> : null}
    </View>
  );
}

function Pill({ title, label, on, color, disabled, onPress }: { title: string; label?: string; /** Whether it's the one shown; left out for a button that does something. */ on?: boolean; color?: string; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={on === undefined ? 'button' : 'tab'}
      accessibilityLabel={label ?? title}
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      hitSlop={{ top: 5, bottom: 5 }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={pressDim({ minHeight: 34, minWidth: 34, paddingHorizontal: space.md, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on && color ? color : c.fill, opacity: disabled ? dim.disabled : 1 })}
    >
      <Text style={{ color: on ? c.onTrack : c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
  );
}

/** Every bar of the song's drums in one row, with what plays now over it. */
export function SongBars({ beat: b }: { beat: Beat }) {
  const sections = b.song.sections;
  return <DrumStrip song={b.song} drums={b.drums} color={b.color} selectedKey={b.shownPart.key} head={b.head} nameOf={(k) => (k === OTHER_BARS ? (sections.length > 0 ? 'Other' : 'Bars') : (sections.find((s) => s.id === k)?.name ?? ''))} onOpen={b.openBar} />;
}

/** The sounds Add a sound offers, each a row the grid doesn't have yet. */
export const soundsToAdd = (b: Beat): MenuItem[] => b.toAdd.map((sound: DrumSound) => ({ title: DRUM_SOUND_LABEL[sound], onPress: () => b.addRow(sound) }));

/** The height of the status line, whichever of its messages shows. */
const STATUS_H = 24;

/**
 * Why the beats can't be made, or that they're being made. Every state has the same least height: each edit flips the
 * line between "Updating" (a spinner) and plain text, and a height that changes moves what's around it.
 */
export function BeatStatus({ beat: b }: { beat: Beat }) {
  const c = useColors();
  const { status, refusal, song } = b;
  return (
    <View style={{ minHeight: STATUS_H, justifyContent: 'center', gap: space.sm }}>
      {b.told ? <Body style={{ fontSize: size.small }}>{b.told}</Body> : null}
      {refusal ? (
        <>
          <Body soft style={{ fontSize: size.small }}>{refusal}</Body>
          {!song.bpm ? <SetTempo song={song} change={b.change} disabled={b.disabled} /> : null}
        </>
      ) : status?.making ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <ActivityIndicator size="small" color={c.inkSoft} style={{ height: STATUS_H }} />
          <Body soft style={{ flex: 1, fontSize: size.small }}>Updating the Drums track</Body>
          {status.done === undefined ? null : <Body soft style={{ fontSize: size.small }}>{`${Math.round(status.done * 100)}%`}</Body>}
        </View>
      ) : status && !status.making ? (
        <Body soft style={{ fontSize: size.small }}>Couldn't make the drums. {status.failed}</Body>
      ) : (
        <Body soft style={{ fontSize: size.small }}>The Drums track updates by itself after each change.</Body>
      )}
    </View>
  );
}
