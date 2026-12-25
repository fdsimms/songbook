import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { RECENT, songChoices, stepsOf, TO_MOVE_ON, type EarMode } from '../../core/ear';
import { headRoom, type HeadWords } from '../../core/earNumbers';
import { stairsFor } from '../../core/earStairs';
import { BAR_H, DOT, DrillHead, lineRule, PlayButton, SLOT_H, TapToHear } from '../ear/parts';
import { Body, Button } from '../kit';
import { GhostBlock, GhostPara, GhostText, NotYet, Skeleton } from '../Skeleton';
import { TermHelpButton } from '../TermHelp';
import { dim, radius, size, space, useColors, weight } from '../theme';

const nothing = () => undefined;
const NONE: readonly string[] = [];
/** The key the words are measured in, one of the longest to write. */
const A_FLAT = 8;
/** What a line in a major key offers, inside it and out. */
const lineChoices = (inversions: boolean) => Object.values(songChoices({ scale: 'major', numbers: [] }, inversions)).flat();
const LINE_CHOICES = { plain: lineChoices(false), inverted: lineChoices(true) };

/** A question on Ear training's Notes or Chords (src/ui/ear/EarDrill.tsx) while the step it asks from is read. */
export function DrillSkeleton({ mode }: { mode: EarMode }) {
  const c = useColors();
  const what = mode === 'notes' ? 'note' : 'chord';
  const room = useMemo(() => headRoom({ mode, tonic: A_FLAT, scale: 'major' }, stepsOf(mode)[1].choices), [mode]);
  return (
    <Skeleton label="Loading your progress" style={{ gap: space.lg }}>
      <DrillCard>
        <Head over="In the key of A flat major" title={mode === 'notes' ? 'Which step of the scale is this note?' : 'Which chord is this?'} room={room} />
        <GhostStairs mode={mode} />
        <TapToHear what={what} shown={false} />
        <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          <Button title="Hear the key again" small disabled onPress={nothing} />
        </View>
      </DrillCard>
      {/* Where Next comes once there's an answer. */}
      <View style={{ opacity: 0 }}>
        <Button title={`Next ${what}`} kind="primary" onPress={nothing} />
      </View>
      <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <GhostText style={{ fontSize: size.small }}>{`Step 2 of ${stepsOf(mode).length}`}</GhostText>
          <NotYet>
            <Body style={{ color: c.accent, fontSize: size.small, fontWeight: weight.semibold }}>Steps</Body>
          </NotYet>
        </View>
        <GhostText style={{ fontSize: size.lead, fontWeight: weight.semibold }}>{stepsOf(mode)[1].title}</GhostText>
        <View style={{ height: BAR_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {Array.from({ length: RECENT }, (_, i) => (
            <GhostBlock key={i} style={{ width: DOT, height: DOT, borderRadius: radius.pill }} />
          ))}
        </View>
        <Body soft style={{ fontSize: size.small }}>{`${TO_MOVE_ON} of ${RECENT} right moves you to the next step.`}</Body>
      </View>
    </Skeleton>
  );
}

/** A line to name on Your songs (src/ui/ear/SongDrill.tsx) while the songs are read for one. `inversions` is null until it's known whether they're asked for. */
export function SongDrillSkeleton({ inversions }: { inversions: boolean | null }) {
  return (
    <Skeleton label="Finding lines in your songs" style={{ gap: space.lg }}>
      <DrillCard>
        <Head over="In the key of A flat major" title="A line from one of your songs" under="4 chords" />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {[0, 1, 2, 3].map((i) => (
            <GhostBlock key={i} style={{ flex: 1, height: SLOT_H, borderRadius: radius.md }} />
          ))}
        </View>
        <GhostStairs mode="chords" choices={inversions ? LINE_CHOICES.inverted : LINE_CHOICES.plain} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
          <Button title="Hear the key again" small disabled onPress={nothing} />
          <Button title="Bass only" small disabled onPress={nothing} />
        </View>
      </DrillCard>
      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row' }}>
          <Button title="Delete" small icon="delete.left" disabled onPress={nothing} />
        </View>
        {inversions === null ? <GhostPara style={{ fontSize: size.small }}>{lineRule(false)}</GhostPara> : <Body soft style={{ fontSize: size.small }}>{lineRule(inversions)}</Body>}
      </View>
    </Skeleton>
  );
}

function DrillCard({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.lg, gap: space.md }}>{children}</View>;
}

/** The real head: Play can't be pressed yet, and the key, `over` the question, isn't chosen. */
function Head({ over, title, under, room }: { over: string; title: string; under?: string; room?: HeadWords }) {
  return (
    <DrillHead
      play={
        <View style={{ opacity: dim.disabled }}>
          <PlayButton label="Play" sounding={false} making={false} onPress={nothing} />
        </View>
      }
      over={<GhostText style={{ fontSize: size.small }}>{over}</GhostText>}
      mark={
        <NotYet>
          <TermHelpButton name="the numbers" open={false} onPress={nothing} />
        </NotYet>
      }
      title={title}
      under={under ? <GhostText style={{ fontSize: size.small }}>{under}</GhostText> : undefined}
      room={room}
    />
  );
}

/** The staircase's steps where they'll be, whichever of them the question asks for. `choices` adds those off the stairs. */
function GhostStairs({ mode, choices = NONE }: { mode: EarMode; choices?: readonly string[] }) {
  const [width, setWidth] = useState(0);
  const stairs = useMemo(() => stairsFor(mode, 'major', choices, width, false), [mode, choices, width]);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: stairs.height }}>
      {width > 0
        ? stairs.steps.map((s, i) => <GhostBlock key={i} style={{ position: 'absolute', left: s.x, top: s.y, width: s.width, height: s.height, borderRadius: s.floating ? radius.md : Math.min(radius.md, s.width / 2) }} />)
        : null}
    </View>
  );
}
