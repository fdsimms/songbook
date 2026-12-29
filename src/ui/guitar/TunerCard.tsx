import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { guitarChannel, guitarInput, guitarNotice, PLUG_IN, type GuitarNotice } from '../../core/guitarInput';
import type { Guitar } from '../../core/guitar';
import { meterFill } from '../../core/meters';
import { IN_TUNE } from '../../core/tuner';
import { useApp } from '../../state/AppState';
import { pickGuitarInput, settle, useGuitar } from '../../state/guitar';
import { deviceName } from '../../state/plugins';
import { useGuitarLevel } from '../../state/useGuitarLevel';
import { useTuner } from '../../state/useTuner';
import { Button, Icon, OpenSettingsApp, pressDim } from '../kit';
import { MoreMenu } from '../MoreMenu';
import type { MenuItem } from '../menu';
import { MeterBar } from '../song/LayerMeters';
import { Needle } from '../song/Tuner';
import { radius, size, space, tabular, useColors, useWideScale, weight } from '../theme';

/** The least the tuner's part is tall, so a line said in its place doesn't move what's under it. */
const TUNER_H = 60;
/** The note's column: wide enough for "G#". */
const NOTE_W = 62;

/**
 * The top of the Guitar tab: a tuner that always listens while the tab is open, and which input the guitar is on with how loud it
 * comes in. What's wrong, or what to do to hear it, takes the tuner's place (src/core/guitarInput.ts `guitarNotice`).
 */
export function TunerCard({ guitar, listening }: { guitar: Guitar; /** The tab is the screen that shows. */ listening: boolean }) {
  const c = useColors();
  const { status, inputs } = useGuitar();
  const on = status.kind === 'on';
  const { meter, tooLoud } = useGuitarLevel(listening && on);
  return (
    <View style={{ borderRadius: radius.lg, backgroundColor: c.surface, paddingHorizontal: space.md, paddingVertical: space.md, gap: space.md }}>
      <View style={{ minHeight: Math.round(TUNER_H * useWideScale()), justifyContent: 'center' }}>
        {on ? (
          <Tuner listening={listening} notice={guitarNotice(status.route, tooLoud, deviceName())} tooLoud={tooLoud} />
        ) : status.kind === 'starting' ? (
          <Said title="Turning on" body="Getting the interface ready." />
        ) : status.kind === 'failed' ? (
          <Said title="The guitar isn't on" body={status.reason}>
            <OpenSettingsApp text={status.reason} />
            <Button title="Try again" small onPress={() => void settle()} />
          </Said>
        ) : inputs.length > 0 && !guitar.on ? (
          <Said title="Guitar is off" body="Turn it on with the switch above." />
        ) : (
          <Said {...PLUG_IN}>
            {/* Never by itself: a headset's microphone looks the same to iOS (`guitarInput`). */}
            {inputs.length > 0 ? <Button title="Use the headphone jack" small onPress={() => pickGuitarInput(inputs[0].uid)} /> : null}
          </Said>
        )}
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 28 }}>
        <InputName guitar={guitar} />
        <View accessible accessibilityLabel={`Input level, ${Math.round(meterFill(meter.level) * 100)} percent`} style={{ flex: 1, height: 8, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
          <MeterBar meter={meter} color={c.level} />
        </View>
      </View>
    </View>
  );
}

/** The tuner itself, or a notice in its place. One that isn't getting in the way of the sound (`tooLoud`) gives way to a note being tuned. */
function Tuner({ listening, notice, tooLoud }: { listening: boolean; notice: GuitarNotice | null; tooLoud: boolean }) {
  const c = useColors();
  const wide = useWideScale();
  const { settings } = useApp();
  const state = useTuner(listening, false, settings.tunerA4);
  const note = state.kind === 'listening' ? state.note : null;
  if (notice && (tooLoud || !note)) return <Said {...notice} />;
  const inTune = !!note && Math.abs(note.cents) <= IN_TUNE;
  const said = state.kind === 'off' ? state.reason : !note ? 'Play one string to tune it' : inTune ? 'In tune' : note.cents < 0 ? `Flat by ${-note.cents} cents` : `Sharp by ${note.cents} cents`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        accessibilityLabel={note ? `${note.name.replace('b', ' flat').replace('#', ' sharp')} ${note.octave}` : 'No note'}
        style={{ width: Math.round(NOTE_W * wide), textAlign: 'center', color: note ? c.ink : c.inkFaint, fontSize: size.display, fontWeight: weight.bold, ...tabular }}
      >
        {note ? note.name : '–'}
      </Text>
      <View style={{ flex: 1, gap: space.xs }}>
        <Needle cents={note?.cents ?? null} inTune={inTune} />
        <Text accessibilityLiveRegion="polite" style={{ color: inTune ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: inTune ? weight.semibold : weight.regular, ...tabular }}>
          {said}
        </Text>
      </View>
    </View>
  );
}

function Said({ title, body, children }: GuitarNotice & { children?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <View accessible accessibilityLiveRegion="polite" style={{ gap: space.xxs }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{title}</Text>
        <Text style={{ color: c.inkSoft, fontSize: size.small, lineHeight: 19 }}>{body}</Text>
      </View>
      {children ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View> : null}
    </View>
  );
}

/** What the guitar is plugged into. With more than one input to be on, a menu of them. */
function InputName({ guitar }: { guitar: Guitar }) {
  const c = useColors();
  const { status, inputs } = useGuitar();
  const route = status.kind === 'on' ? status.route : null;
  const name = route?.name ?? guitarInput(inputs, guitar.input)?.name ?? 'No interface';
  const channel = route ? guitarChannel(route, guitar.channels[route.uid]) : 0;
  const text = (
    <Text numberOfLines={1} style={{ flexShrink: 1, color: route ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: weight.semibold }}>
      {name}
    </Text>
  );
  const items: MenuItem[] = [
    ...(inputs.length > 1 ? inputs.map((i) => ({ title: i.name, checked: i.uid === route?.uid, onPress: () => pickGuitarInput(i.uid) })) : []),
    ...(route && route.channels > 1
      ? Array.from({ length: route.channels }, (_, i) => ({ title: `Input ${i + 1}`, checked: i === channel, ...(i === 0 ? { heading: `Guitar is in` } : {}), onPress: () => pickGuitarInput(route.uid, i) }))
      : []),
  ];
  if (!route || items.length === 0) return <View style={{ maxWidth: '60%' }}>{text}</View>;
  const label = `${name}${route.channels > 1 ? `, input ${channel + 1}` : ''}. Choose where the guitar is plugged in.`;
  return (
    <View style={{ maxWidth: '60%' }}>
      <MoreMenu
        label={label}
        title="Where the guitar is plugged in"
        items={items}
        trigger={(show) => (
          <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={show} style={pressDim({ flexDirection: 'row', alignItems: 'center', gap: space.xs, cursor: 'pointer' })}>
            {text}
            <Icon name="chevron.down" size={11} color={c.ink} fallback="▾" />
          </Pressable>
        )}
      />
    </View>
  );
}
