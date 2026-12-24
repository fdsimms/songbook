import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { effectControls, type EffectControls } from '../../core/effectControls';
import { STEP_LABEL, type EffectStep } from '../../core/effectOrder';
import { effectPicture, type EffectPicture } from '../../core/effectPictures';
import { effectsOf } from '../../core/effects';
import { lineIsOn } from '../../core/lines';
import { squeezeFill, squeezeLabel } from '../../core/meters';
import type { TermId } from '../../core/termHelp';
import type { SummaryTimes } from '../../core/trackPanel';
import type { Track, TrackEffects } from '../../core/types';
import { useCompressionMeter } from '../../state/meters';
import type { SpectrumSource } from '../../state/spectrum';
import { radius, size, space, tabular, useWideScale, weight } from '../theme';
import { CardChoiceMenu, CardChoiceRow, CardFrame, CardPicture, DIAL, Dial, Dials, useCardControls, useCardInk, type CardPlace } from './EffectCardParts';
import { EqCard } from './EqCard';

/**
 * One of a track's effects as a card (EffectChain.tsx lists them in the order they play): a picture of what it does to
 * a sound, which follows its knobs, and its choices. What's on each is src/core/effectControls.ts, and the pictures
 * are src/core/effectPictures.ts. A setting a line changes over the song (src/core/lines.ts) says it follows the line,
 * and waits until the line is off.
 */
export function EffectCard({ track, effect, times, onChange, spectrum, place }: { track: Track; effect: EffectStep; times: SummaryTimes; onChange: (effects: TrackEffects) => void; /** Where the EQ's spectrum comes from: this track, playing or not. */ spectrum: SpectrumSource; place: CardPlace }) {
  const effects = effectsOf(track);
  if (effect === 'eq') return <EqCard eq={effects.eq} onChange={(eq) => onChange({ ...effects, eq })} spectrum={spectrum} place={place} />;
  return (
    <ControlsCard
      title={STEP_LABEL[effect]}
      help={effect}
      on={effects[effect].on}
      onToggle={(on) => onChange({ ...effects, [effect]: { ...effects[effect], on } })}
      saved={effects}
      controlsOf={(e) => effectControls(e, effect, times)}
      onChange={onChange}
      picture={(e, w, h) => effectPicture(e, effect, w, h, track.pan)}
      follows={(k) => !!k.line && lineIsOn(track, k.line)}
      meter={effect === 'compression' ? <TurningDown trackId={track.id} /> : null}
      place={place}
    />
  );
}

/** How tall the picture is on an open card. */
const PICTURE = 104;

/** Any effect's card but the EQ's: a track's, the whole mix's, the song reverb's and the song echo's. */
export function ControlsCard<T>({
  title,
  help,
  on,
  onToggle,
  saved,
  controlsOf,
  onChange,
  picture,
  follows,
  meter,
  place,
  children,
}: {
  title: string;
  help?: TermId;
  on: boolean;
  onToggle: (on: boolean) => void;
  saved: T;
  controlsOf: (settings: T) => EffectControls<T>;
  onChange: (next: T) => void;
  picture: (settings: T, w: number, h: number) => EffectPicture;
  /** Whether a line over the song sets this knob for now. */
  follows?: React.ComponentProps<typeof Dials<T>>['follows'];
  /** Under the picture, while it's open. */
  meter?: React.ReactNode;
  place: CardPlace;
  /** Under the choices, while it's open. */
  children?: React.ReactNode;
}) {
  const card = useCardControls(saved, controlsOf, onChange);
  const { knobs, choices } = card.controls;
  const { shape } = place;
  // In the drawer a choice that says what it is stands beside the switch, and the rest in a column beside the knobs.
  const plain = shape === 'strip' ? choices.filter((ch) => ch.plain) : [];
  const beside = shape === 'strip' ? choices.filter((ch) => !ch.plain) : [];
  return (
    <CardFrame title={title} help={help} on={on} onToggle={onToggle} {...place} menu={plain.length > 0 ? plain.map((ch) => <CardChoiceMenu key={ch.id} bare choice={ch} of={title} turns={card} />) : undefined}>
      {shape === 'tile' ? (
        <TileDial knob={knobs[0]} of={title} turns={card} follows={follows?.(knobs[0])} onOpen={place.onOpen} />
      ) : (
        <View style={{ flexDirection: 'row', gap: space.md, flex: shape === 'strip' ? 1 : undefined }}>
          <View style={{ flex: 1, gap: space.sm }}>
            <Picture draw={(w, h) => picture(card.shown, w, h)} h={shape === 'strip' ? undefined : PICTURE} />
            {meter}
            <Dials knobs={knobs} of={title} turns={card} diameter={DIAL[shape]} follows={follows} />
          </View>
          {beside.length > 0 ? (
            <View style={{ gap: space.sm, justifyContent: 'center' }}>
              {beside.map((ch) => (
                <CardChoiceMenu key={ch.id} choice={ch} of={title} turns={card} />
              ))}
            </View>
          ) : null}
        </View>
      )}
      {shape === 'sheet' ? choices.map((ch) => <CardChoiceRow key={ch.id} choice={ch} turns={card} />) : null}
      {shape === 'sheet' ? children : null}
    </CardFrame>
  );
}

function TileDial<T>({ onOpen, ...dial }: Omit<React.ComponentProps<typeof Dial<T>>, 'diameter' | 'beside' | 'onPress'> & { onOpen?: () => void }) {
  return <Dial {...dial} beside diameter={DIAL.tile} onPress={onOpen} />;
}

/** `h` tall, or in the drawer as tall as its knobs leave, so every card's knobs are in one row. */
function Picture({ draw, h }: { draw: (w: number, h: number) => EffectPicture; h?: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const tall = h ?? box.h;
  return (
    <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: Math.floor(e.nativeEvent.layout.height) })} style={h === undefined ? { flex: 1, minHeight: 40, overflow: 'hidden' } : { height: h }}>
      {box.w > 0 && tall > 0 ? <CardPicture picture={draw(box.w, tall)} w={box.w} h={tall} /> : null}
    </View>
  );
}

/** "Turning down": how many dB the compressor takes off the loud parts right now, from the engine's meters. Its place is kept while nothing plays. */
function TurningDown({ trackId }: { trackId: string }) {
  const card = useCardInk();
  const db = useCompressionMeter(trackId);
  const text = { color: card.ink, fontSize: size.tiny } as const;
  return (
    <View accessible accessibilityLabel={db === null ? 'Turning down. Shows how much while the song plays.' : `Turning down ${squeezeLabel(db)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Text style={{ ...text, fontWeight: weight.medium }}>Turning down</Text>
      <View style={{ flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: card.wash, overflow: 'hidden' }}>
        <View style={{ height: 6, borderRadius: radius.pill, width: `${Math.round(squeezeFill(db ?? 0) * 100)}%`, backgroundColor: card.mark }} />
      </View>
      <Text style={{ ...text, minWidth: 44, textAlign: 'right', fontWeight: weight.semibold, ...tabular }}>{db === null ? '' : squeezeLabel(db)}</Text>
    </View>
  );
}
