import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { alternatesFor, chooseAlternate } from '../../core/alternates';
import { stripChords } from '../../core/chords';
import { keyAtCursor } from '../../core/keyChanges';
import { addKeyChange, addSection, chordAtCaret, chordOver, newSectionName } from '../../core/lineTyping';
import { SLASH_COMMANDS, type SlashName } from '../../core/slash';
import { whereSung } from '../../core/sungLine';
import { setSureness, surenessFor } from '../../core/sureness';
import type { Settings, Song } from '../../core/types';
import { lineStresses, lineSyllables } from '../../core/words';
import type { Transport } from '../../state/useTransport';
import type { Change } from '../../state/useSong';
import { tap } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';
import { ChordPicks, Pick, PickLine, PickNote, PickRow, SectionPicks, SurePicks } from './EditPicks';
import { LoopButton } from './LoopButton';
import { LyricsPill } from './LyricsPill';
import { StressDots } from './StressDots';
import { LOOK_UPS, TOOL_LOOK } from './toolLooks';
import { ToolBar } from './ToolParts';
import type { LineTyping } from './useLineTyping';

export type WritingTab = 'sections' | 'chords' | 'versions' | 'tools' | 'sure';

const TABS = [
  { value: 'sections', label: 'Sections' },
  { value: 'chords', label: 'Chords' },
  { value: 'versions', label: 'Versions' },
  { value: 'tools', label: 'Tools' },
] as const;

const hintOf = (name: SlashName) => SLASH_COMMANDS.find((s) => s.name === name)!.hint;

/**
 * The bar while the lyrics are typed on: over the keyboard, or under the lyrics where there's no on-screen one. At the top is what the line
 * comes to (its syllables, and which are stressed), then Sections, Chords, Versions and Tools, and a row of what the one picked has.
 * `said` is said in place of the line's count.
 */
export function WritingBar({ song, change, transport, settings, updateSettings, typing, tab, onTab, onTool, onVersions, said, onDone }: { song: Song; change: Change; transport: Transport; settings: Settings; updateSettings(changes: Partial<Settings>): Promise<void>; typing: LineTyping; tab: WritingTab; onTab: (tab: WritingTab) => void; onTool: (name: SlashName) => void; /** Opens the line's versions under it, to write one, and where it's sung. */ onVersions: () => void; said: string | null; /** Left out where Done is at the top of the screen. */ onDone?: () => void }) {
  const c = useColors();
  const { caret, raw, parts } = typing;
  const count = parts.kind === 'lyric' ? lineSyllables(raw) : 0;
  const sung = /\S/.test(parts.words) && parts.kind === 'lyric';
  const about = said ?? (parts.kind === 'section' ? 'Section name' : count > 0 ? `${count} ${count === 1 ? 'syllable' : 'syllables'}` : parts.chords.length > 0 ? 'Chords, no words' : 'New line');
  const versions = alternatesFor(song, raw)?.options ?? [];
  const isSung = useMemo(() => sung && whereSung(song, caret.line) !== null, [song.lyrics, song.tracks, song.takes, caret.line, sung]);
  return (
    <ToolBar>
      <View style={{ minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Text numberOfLines={1} accessibilityLiveRegion={said ? 'polite' : 'none'} style={{ color: c.inkSoft, fontSize: size.small }}>{about}</Text>
        <View style={{ flex: 1, height: 14, paddingTop: space.xxs, overflow: 'hidden' }}>{count > 0 && !said ? <StressDots stresses={lineStresses(raw)} /> : null}</View>
        {onDone ? <LyricsPill main title="Done" hint="Stops typing" onPress={onDone} /> : null}
      </View>
      {/* On two rows where there isn't room: a narrow sidebar, or larger text. */}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xsm }}>
        {TABS.map((t) => {
          const on = t.value === (tab === 'sure' ? 'tools' : tab);
          return (
            <Pressable
              key={t.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => {
                tap();
                onTab(t.value);
              }}
              style={({ pressed }) => ({ flexGrow: 1, minHeight: 36, paddingHorizontal: space.xs, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.fill, cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
            >
              <Text numberOfLines={1} style={{ color: on ? c.onAccent : c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {/* A row of its own for each, so one scrolled along doesn't leave the next one scrolled. */}
      <PickRow key={tab}>{picks()}</PickRow>
    </ToolBar>
  );

  function picks() {
    if (tab === 'sections') return <SectionPicks lyrics={song.lyrics} onSection={(name, repeats) => typing.edit((l, at) => addSection(l, at, repeats ? name : newSectionName(l, name), repeats))} />;
    if (tab === 'chords') {
      if (parts.kind === 'section') return <PickNote>Put the cursor on a line of words to add a chord.</PickNote>;
      const over = chordOver(song.lyrics, caret);
      return (
        <ChordPicks
          songKey={keyAtCursor(song.lyrics, song.key, typing.cursor)}
          mainKey={song.key}
          lyrics={song.lyrics}
          over={over}
          onChord={(chord) => typing.edit((l, at) => chordAtCaret(l, at, chord === over ? null : chord))}
          onKeyChange={(key) => typing.edit((l, at) => addKeyChange(l, at, key))}
        />
      );
    }
    if (tab === 'versions') {
      if (!sung) return <PickNote>Put the cursor on a line of words to write another version of it.</PickNote>;
      return (
        <>
          {versions.length > 0 ? null : <PickNote>This line has no other versions.</PickNote>}
          {versions.map((v, i) => (
            <Pick key={`${i} ${v}`} label={stripChords(v).trim()} a11y={`Use: ${stripChords(v)}`} onPress={() => typing.edit((l, at) => ({ lyrics: l, line: at.line, at: Infinity, kept: at.line }), (s) => chooseAlternate(s, caret.line, i, new Date()))} />
          ))}
          <Pick label={versions.length > 0 ? 'Edit versions' : 'Write one'} icon="square.and.pencil" fallback="✎" soft onPress={onVersions} />
        </>
      );
    }
    if (tab === 'sure') {
      return (
        <>
          <Pick label="Back" soft a11y="Back to Tools" onPress={() => onTab('tools')} />
          <SurePicks markable={sung} level={surenessFor(song, raw)} onPick={(level) => change((s) => setSureness(s, caret.line, level, new Date()), { now: true })} />
        </>
      );
    }
    const tool = (name: keyof typeof TOOL_LOOK, on?: boolean) => <Pick key={name} label={TOOL_LOOK[name].title} icon={TOOL_LOOK[name].icon} fallback={TOOL_LOOK[name].fallback} hint={hintOf(name)} on={on} onPress={() => onTool(name)} />;
    return (
      <>
        <LoopButton song={song} cursor={typing.cursor} transport={transport} />
        <Pick label="Spotlight" icon="scope" fallback="◎" hint="Fades the lines you aren't typing on" on={settings.spotlight} onPress={() => void updateSettings({ spotlight: !settings.spotlight })} />
        {tool('sounds', settings.focusSounds)}
        {tool('shape')}
        {tool('timer')}
        {tool('deal')}
        {tool('cut')}
        {isSung ? <Pick label="Where it's sung" icon="waveform" fallback="≋" hint="Shows which take sings this line, and plays it from there" onPress={onVersions} /> : null}
        <Pick label="How sure" a11y="How sure you are of this line" onPress={() => onTab('sure')} />
        <PickLine />
        {LOOK_UPS.map(({ name, title }) => (
          <Pick key={name} label={title} hint={hintOf(name)} onPress={() => onTool(name)} />
        ))}
      </>
    );
  }
}
