import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { bandControls } from '../../core/effectControls';
import { EQ_MOST_BANDS, bandName, pitchLabel, withBandAdded, withBandChanged, withBandRemoved } from '../../core/eq';
import { CUT_DEEPEST, cutFallsShort, cutFor, cutOffered } from '../../core/spectrum';
import type { Eq } from '../../core/types';
import { useSpectrum, type SpectrumSource } from '../../state/spectrum';
import { Waiting } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { radius, size, space, weight } from '../theme';
import { CardChoiceRow, CardFrame, CardPill, Dials, DIAL, useCardControls, useCardInk, type CardPlace } from './EffectCardParts';
import { EqBandChips } from './EqBandChips';
import { EqGraph } from './EqGraph';

/** How tall the graph is on a shut card, on an open one, and in the drawer, where it fills what's left. */
const GRAPH = { tile: 58, sheet: 190, strip: undefined } as const;

/**
 * The EQ's card, on a track and on the whole mix (src/core/eq.ts): the graph with the track's spectrum behind it
 * (src/state/spectrum.ts), knobs for the picked band, and a pitch that rings out with a button to cut it. Opened on
 * the phone it also has the bands as chips, the band's type and the low cut; in the drawer of a wide window those are
 * in its menu. A drag or a knob moves the curve as it goes and saves once it's let go.
 */
export function EqCard({ eq, onChange, spectrum, place }: { eq: Eq; onChange: (eq: Eq) => void; spectrum: SpectrumSource; place: CardPlace }) {
  const view = useSpectrum(spectrum);
  const [selected, setSelected] = useState(Math.min(1, eq.bands.length - 1));
  const index = Math.min(selected, eq.bands.length - 1);
  const card = useCardControls(eq, (q) => bandControls(q, index), onChange);
  const band = index >= 0 ? eq.bands[index] : null;
  const ring = view.ringing && cutOffered(eq, view.ringing) ? view.ringing : null;
  const full = eq.bands.length >= EQ_MOST_BANDS;
  const strip = place.shape === 'strip';

  const add = () => {
    onChange(withBandAdded(eq));
    setSelected(eq.bands.length);
  };
  const cut = () => {
    if (!ring) return;
    onChange(withBandAdded(eq, cutFor(ring)));
    setSelected(eq.bands.length);
  };
  const remove = () => onChange(withBandRemoved(eq, index));
  const kind = card.controls.choices[0];

  return (
    <CardFrame
      title="EQ"
      help="eq"
      on={eq.on}
      onToggle={(on) => onChange({ ...eq, on })}
      {...place}
      menu={
        strip ? (
          <EqMenu
            band={band ? `Band ${index + 1}, ${bandName(band)}` : null}
            items={[
              ...(ring && !full ? [{ title: `Cut the ringing at ${pitchLabel(ring.at)}`, onPress: cut }] : []),
              ...(kind ? kind.options.map((o) => ({ title: o.label, checked: o.value === kind.value, onPress: () => card.pick(kind.id, o.value) })) : []),
              ...(band ? [{ title: band.on ? 'Turn this band off' : 'Turn this band on', group: true, onPress: () => onChange(withBandChanged(eq, index, { on: !band.on })) }] : []),
              ...(band ? [{ title: 'Remove band', destructive: true, onPress: remove }] : []),
              { title: 'Add a band', group: true, disabled: full, onPress: add },
              { title: 'Cut low rumble', checked: eq.lowCut, onPress: () => onChange({ ...eq, lowCut: !eq.lowCut }) },
            ]}
          />
        ) : undefined
      }
    >
      {place.shape === 'tile' ? (
        <EqGraph eq={card.shown} spectrum={view.spectrum} height={GRAPH.tile} />
      ) : (
        <>
          <View style={{ gap: space.xs, flex: strip ? 1 : undefined }}>
            <EqGraph
              eq={card.shown}
              spectrum={view.spectrum}
              height={GRAPH[place.shape]}
              dots={{
                ringing: ring,
                selected: index,
                onSelect: setSelected,
                onDrag: (i, changes) => card.hold(withBandChanged(card.shown, i, changes)),
                onDragEnd: card.release,
              }}
            />
            {strip && !view.failed ? null : <CardNote text={view.note} waiting={view.reading} />}
          </View>
          {strip ? null : (
            <>
              {ring ? <Ringing at={ring.at} full={full} short={cutFallsShort(ring)} onCut={cut} /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                <View style={{ flex: 1 }}>
                  <EqBandChips bands={eq.bands} selected={band ? index : -1} onPick={setSelected} onToggle={(i, on) => onChange(withBandChanged(eq, i, { on }))} />
                </View>
                {full ? null : <CardPill title="Add a band" icon="plus" onPress={add} />}
              </View>
              {band && !band.on ? <CardNote text="This band is off. Tap its number to turn it on. Its settings are kept." /> : null}
            </>
          )}
          {/* Room for a bell's Width is kept on a shelf too, so the others stay where they are. */}
          {band ? <Dials knobs={card.controls.knobs} slots={3} of={`EQ band ${index + 1}`} turns={card} diameter={DIAL[place.shape]} /> : null}
          {strip ? null : (
            <>
              {kind ? <CardChoiceRow choice={kind} turns={card} /> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
                <CardPill title="Cut low rumble" icon={eq.lowCut ? 'checkmark' : undefined} on={eq.lowCut} onPress={() => onChange({ ...eq, lowCut: !eq.lowCut })} />
                {band ? <CardPill title="Remove band" icon="trash" onPress={remove} /> : null}
              </View>
            </>
          )}
        </>
      )}
    </CardFrame>
  );
}

/** A line under something on a card. `waiting`: it says what's still going on, so a spinner goes before it. */
export function CardNote({ text, waiting }: { text: string; waiting?: boolean }) {
  const card = useCardInk();
  if (waiting) return <Waiting small text={text} color={card.ink} />;
  return <Text style={{ color: card.ink, fontSize: size.small }}>{text}</Text>;
}

function EqMenu({ band, items }: { band: string | null; items: React.ComponentProps<typeof MoreMenu>['items'] }) {
  const card = useCardInk();
  return <MoreMenu label="More EQ controls" title={band ?? undefined} icon="ellipsis" fallback="⋯" color={card.ink} background={card.wash} diameter={26} items={items} />;
}

function Ringing({ at, full, short, onCut }: { at: number; full: boolean; short: boolean; onCut: () => void }) {
  const card = useCardInk();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: card.wash }}>
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text style={{ color: card.ink, fontSize: size.body, fontWeight: weight.semibold }}>Rings out at {pitchLabel(at)}</Text>
        <CardNote text={full ? 'The EQ has all eight bands already. Remove one to cut this.' : 'Louder than the pitches around it all through the song.'} />
        {!full && short ? <CardNote text={`The cut takes off ${CUT_DEEPEST} dB, so it may still stand out.`} /> : null}
      </View>
      {full ? null : <CardPill title="Cut it" on onPress={onCut} />}
    </View>
  );
}
