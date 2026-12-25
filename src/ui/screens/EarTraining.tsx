import React, { useState } from 'react';
import { COLUMN } from '../../core/layout';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EarMode } from '../../core/ear';
import { useEarProgress } from '../../state/useEarProgress';
import { EarDrill } from '../ear/EarDrill';
import { SongDrill } from '../ear/SongDrill';
import { StepsList } from '../ear/StepsList';
import { Body, Segmented } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { DrillSkeleton, SongDrillSkeleton } from '../skeletons/Drill';
import { space, useContentMax } from '../theme';

type Tab = EarMode | 'songs';

/**
 * Ear training (src/core/ear.ts): naming steps of the scale and chords by ear, in steps that move on as
 * the answers come right, and naming the chords of lines from the songs.
 */
export function EarTrainingScreen() {
  const contentWidth = useContentMax(COLUMN.drill);
  const insets = useSafeAreaInsets();
  const { progress, answer, pickStep, message } = useEarProgress();
  const [tab, setTab] = useState<Tab>('notes');
  const [steps, setSteps] = useState(false);
  // A new drill each time a step is picked, so its first question is from that step.
  const [round, setRound] = useState(0);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Ear training" column={COLUMN.drill} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      >
        <Segmented<Tab>
          options={[
            { value: 'notes', label: 'Notes' },
            { value: 'chords', label: 'Chords' },
            { value: 'songs', label: 'Your songs' },
          ]}
          value={tab}
          onChange={(t) => {
            setTab(t);
            setSteps(false);
          }}
        />
        {tab === 'songs' ? (
          progress ? <SongDrill progress={progress} /> : <SongDrillSkeleton inversions={null} />
        ) : !progress ? (
          <DrillSkeleton mode={tab} />
        ) : steps ? (
          <StepsList
            mode={tab}
            progress={progress}
            onPick={(s) => {
              pickStep(tab, s);
              setRound((r) => r + 1);
              setSteps(false);
            }}
            onDone={() => setSteps(false)}
          />
        ) : (
          <EarDrill key={`${tab}-${round}`} mode={tab} progress={progress} onAnswer={answer} onSteps={() => setSteps(true)} />
        )}
        {message ? (
          <View>
            <Body soft>{message}</Body>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
