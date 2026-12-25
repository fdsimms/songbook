import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { FontId } from '../../core/appearance';
import type { ChordView } from '../../core/chords';
import type { Settings } from '../../core/types';
import { PanelSheet } from '../FloatingPanel';
import { Group, IconButton, Row, Segmented, Switch } from '../kit';
import { SheetHeader } from '../SheetHeader';
import { size, space, useColors } from '../theme';
import { LyricsFontList, useLyricsFontName } from './LyricsFontPicker';

export const VIEW_LABEL: Record<ChordView, string> = { chords: 'Chords', shapes: 'Capo shapes', numbers: 'Numbers' };

/** What View shows: its own rows, or one of the two that open in it. */
export type LyricsViewPage = 'main' | 'history' | 'font';

/** How many of View's switches are on, for its button (LyricsPill.tsx), so it says something is while it's closed. */
export function lyricsViewCount({ marks, settings, rhymes, scraps }: { /** Whether Syllables, Rhyme scheme, Stresses and Chord tray are offered (reading, with lyrics). */ marks: boolean; settings: Settings; rhymes: boolean; scraps: boolean }): number {
  const shown = marks ? [settings.syllables, settings.rhymeScheme, settings.stresses, settings.chordTray] : [];
  return [...shown, rhymes, scraps].filter(Boolean).length;
}

/**
 * View, from the row at the top of the lyrics: a sheet on a phone, and a panel beside the lyrics in a roomy window. It holds
 * everything about the lyrics but the words: learning them, editing them as text, their earlier versions, their font, what can be tapped on them, what's
 * drawn on them (syllable counts, the rhyme scheme, stresses), the tools that open beside them, and how chords are written.
 * `over` is what opens over it (the Compare lyrics sheet), which iOS only shows from inside the sheet that's up.
 */
export function LyricsView({
  open,
  onClose,
  page,
  onPage,
  settings,
  updateSettings,
  marks,
  views,
  view,
  rhymes,
  onRhymes,
  scraps,
  onScraps,
  onLearn,
  onText,
  history,
  font,
  taps,
  over,
}: {
  open: boolean;
  onClose: () => void;
  page: LyricsViewPage;
  onPage: (page: LyricsViewPage) => void;
  settings: Settings;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  /** Whether Syllables, Rhyme scheme, Stresses and Chord tray are offered (reading, with lyrics). */
  marks: boolean;
  /** The ways the chords can be written; the choice is offered when there's more than one. */
  views: ChordView[];
  view: ChordView;
  rhymes: boolean;
  onRhymes: () => void;
  scraps: boolean;
  onScraps: () => void;
  /** Null on a draft, and with no words to learn: Learn learns the main lyrics only. */
  onLearn: (() => void) | null;
  /** Opens the lyrics as text (LyricsText.tsx); null while they already are. */
  onText: (() => void) | null;
  /** The History page (LyricsHistory.tsx); null with nothing to save or read yet. */
  history: React.ReactNode | null;
  font: { title: string; value: FontId | undefined; onChange: (font: FontId | undefined) => void };
  /** What can be tapped on the lyrics, a sentence each; none while they're being typed on. */
  taps: string[];
  over: React.ReactNode;
}) {
  const c = useColors();
  const fontName = useLyricsFontName(font.value);
  const [tapsOpen, setTapsOpen] = useState(false);
  // The last version was deleted while its page was open.
  const shown = page === 'history' && !history ? 'main' : page;
  const drawn: [string, string, keyof Pick<Settings, 'syllables' | 'rhymeScheme' | 'stresses' | 'chordTray'>][] = [
    ['Syllables', 'How many in each line', 'syllables'],
    ['Rhyme scheme', 'A letter for each rhyme', 'rhymeScheme'],
    ['Stresses', 'Which syllables are stressed', 'stresses'],
    ['Chord tray', 'Chords to drag onto a word', 'chordTray'],
  ];
  return (
    <PanelSheet
      id="lyricsView"
      open={open}
      onClose={onClose}
      size={{ width: 380, height: 620 }}
      header={
        <SheetHeader
          title={shown === 'history' ? 'History' : shown === 'font' ? font.title : 'View'}
          leading={shown === 'main' ? undefined : <IconButton icon="chevron.left" label="Back to View" diameter={36} color={c.accent} onPress={() => onPage('main')} fallback="‹" />}
          onDone={onClose}
        />
      }
    >
      {shown === 'history' ? (
        history
      ) : shown === 'font' ? (
        <LyricsFontList title={font.title} value={font.value} onChange={font.onChange} />
      ) : (
        <>
          <Group>
            {onLearn ? <Row title="Learn" subtitle="Learn the song by heart" onPress={onLearn} /> : null}
            {onText ? <Row title="Edit as text" subtitle="All the lyrics in one box, with chords in brackets" onPress={onText} /> : null}
            {history ? <Row title="History" subtitle="Earlier versions of these lyrics" onPress={() => onPage('history')} /> : null}
            <Row title={font.title} subtitle={fontName} onPress={() => onPage('font')} />
            {taps.length > 0 ? (
              <View>
                <Row title="What you can tap" expanded={tapsOpen} onPress={() => setTapsOpen(!tapsOpen)} />
                {tapsOpen ? (
                  <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.sm }}>
                    {taps.map((text) => (
                      <Text key={text} style={{ color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.45 }}>{text}</Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </Group>
          <Group>
            {marks
              ? drawn.map(([title, subtitle, key]) => (
                  <Row key={key} title={title} subtitle={subtitle}>
                    <Switch accessibilityLabel={title} value={settings[key]} onValueChange={() => void updateSettings({ [key]: !settings[key] })} />
                  </Row>
                ))
              : null}
            <Row title="Rhymes" subtitle="Rhymes and near rhymes for a word">
              <Switch accessibilityLabel="Rhymes" value={rhymes} onValueChange={onRhymes} />
            </Row>
            <Row title="Scraps" subtitle="Lines and ideas that aren't a song yet">
              <Switch accessibilityLabel="Scraps" value={scraps} onValueChange={onScraps} />
            </Row>
            {marks && views.length > 1 ? (
              <View style={{ padding: space.lg }}>
                <Segmented fit options={views.map((v) => ({ value: v, label: VIEW_LABEL[v] }))} value={view} onChange={(chordView) => void updateSettings({ chordView })} />
              </View>
            ) : null}
          </Group>
        </>
      )}
      {over}
    </PanelSheet>
  );
}
