import React, { useEffect, useMemo, useRef, useState } from 'react';
import { InputAccessoryView, Modal } from 'react-native';
import { caretPlace } from '../../core/caretPlace';
import type { LineShape } from '../../core/lineShape';
import { putCard } from '../../core/scrapDeal';
import { commandWord, isTool, lineAbove, replaceWord, slashAt, untypedSlash, withNote, withoutSlash, type Slash, type SlashName, type ToolName } from '../../core/slash';
import { editSong } from '../../core/song';
import { soundMarks, type SoundMark } from '../../core/soundMarks';
import type { Settings, Song, SongSummary } from '../../core/types';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { NonstopPage } from '../NonstopPage';
import { CutUpPanel } from './CutUpPanel';
import { DealPanel } from './DealPanel';
import { Docked } from './LyricsDock';
import { ShapeBar, TapPanel } from './ShapeBar';
import { SlashMenu, SlashResult, type SlashRun } from './SlashBar';
import { SoundsBar } from './SoundsBar';
import type { LineTyping } from './useLineTyping';
import { WritingBar, type WritingTab } from './WritingBar';

export const WRITING_BAR_ID = 'lyrics-writing-bar';

/** What's in place of the bar: a tool, or where Shape's rhythm is tapped. */
type OpenTool = ToolName | 'tap';
/** The ones that are only tapped, which take the keyboard's place (`ToolPanel`); the others sit over it. */
const PANELS: readonly OpenTool[] = ['deal', 'cut', 'tap'];

export interface WritingTools {
  /** The bar and whatever is open in its place; draw it anywhere inside the lyrics. */
  view: React.ReactNode;
  tab: WritingTab;
  setTab: (tab: WritingTab) => void;
  /** Return was pressed at the end of the caret's line. Answers whether that ran a command typed there. */
  submit: () => boolean;
  /** The lyrics were touched, which brings the keyboard back over a tool that took its place, so the tool gives way to it. */
  focused: () => void;
  /** Whether the keyboard is away because a tool took its place. */
  holding: () => boolean;
  /** The marks the sheet shows while a tool is open. */
  count: boolean;
  scheme: boolean;
  sounds: { lines: ReadonlyMap<number, readonly SoundMark[]>; only: string | null } | null;
}

/**
 * The bar while the lyrics are typed on (WritingBar.tsx) and the writing tools that open in its place, from Tools or by typing "/" at the start
 * of an empty line (src/core/slash.ts). The command that runs (and, for /note, what was typed after it) is taken back out of the lyrics,
 * and its result (`SlashResult`) or its tool stays until it's closed. A tool that isn't for typing takes the keyboard's place
 * too, and touching the lyrics brings that back.
 *
 * `barOnKeyboard`: the bar goes over the on-screen keyboard. A Mac has none, so it's under the lyrics there (LyricsDock.tsx).
 */
export function useWritingTools({ song, change, transport, settings, updateSettings, songs, typing, barOnKeyboard, onVersions, done }: { song: Song; change: Change; transport: Transport; settings: Settings; updateSettings(changes: Partial<Settings>): Promise<void>; /** Every song, for /used. */ songs: readonly SongSummary[]; typing: LineTyping; barOnKeyboard: boolean; onVersions: () => void; /** Whether the bar has Done, where the top of the screen has none. */ done: boolean }): WritingTools {
  const { lyrics } = song;
  const { on, cursor, place, input } = typing;
  const [tab, setTab] = useState<WritingTab>('sections');
  const [ran, setRan] = useState<SlashRun | null>(null);
  const [tool, setToolNow] = useState<OpenTool | null>(null);
  // Read when the keyboard goes away, which is told before the next render.
  const open = useRef(tool);
  const setTool = (next: OpenTool | null) => {
    open.current = next;
    setToolNow(next);
  };
  // The rhythm tapped in Shape, which every line is matched to until it's let go.
  const [tapped, setTapped] = useState<LineShape | null>(null);
  // How many lines Timer put in Scraps, said until the lyrics change.
  const [kept, setKept] = useState<{ lines: number; lyrics: string } | null>(null);
  // The rhyme last put in the lyrics, so the next one replaces it.
  const [inserted, setInserted] = useState('');
  const slash = on ? slashAt(lyrics, cursor) : null;
  const sounds = useMemo(() => (on && settings.focusSounds ? soundMarks(lyrics) : null), [on, settings.focusSounds, lyrics]);
  // The one sound picked in Sounds, until none of the section's words have it.
  const [soundPicked, setSoundPicked] = useState<string | null>(null);
  const families = sounds?.familiesAt(caretPlace(lyrics, cursor).index) ?? [];
  const only = families.some((f) => f.sound === soundPicked) ? soundPicked : null;
  const panel = tool !== null && PANELS.includes(tool) ? tool : null;

  const closeAll = () => {
    setTool(null);
    setRan(null);
    setInserted('');
    setSoundPicked(null);
  };
  // Done, or the keyboard put away: the next line typed on starts with the bar.
  useEffect(() => {
    if (!on) closeAll();
  }, [on]);
  const closeTool = () => {
    setTool(null);
    setSoundPicked(null);
    typing.focus();
  };
  const openTool = (name: OpenTool) => {
    setRan(null);
    setTool(name);
    if (name === 'sounds') void updateSettings({ focusSounds: true });
    // The panel goes where the keyboard was. A Mac has no keyboard to put away, so the caret stays there to type on.
    if (name === 'timer' || (PANELS.includes(name) && barOnKeyboard)) input.current?.blur();
    else if (!PANELS.includes(name)) typing.focus();
  };
  // The word and line it works on are read now, from the lyrics with the command still in them.
  const run = (found: Slash, name: SlashName) => {
    if (isTool(name)) openTool(name);
    else {
      setTool(null);
      setInserted('');
      const note = name === 'note' ? found.arg : '';
      if (note) change((s) => editSong(s, { notes: withNote(s.notes, note) }, new Date()), { now: true });
      setRan({ name, word: commandWord(lyrics, found), above: lineAbove(lyrics, found.start), note });
    }
    if (found.end === found.start) return;
    const away = open.current !== null && barOnKeyboard && (PANELS.includes(open.current) || open.current === 'timer');
    place((l, at) => {
      const now = slashAt(l, at);
      return now ? withoutSlash(l, now) : { lyrics: l, cursor: at };
    }, { focus: !away });
  };

  const bar = !on ? null : ran ? (
    <SlashResult
      run={ran}
      songs={songs}
      songId={song.id}
      onWord={(word) => {
        place((l, at) => replaceWord(l, at, inserted, word));
        setInserted(word);
      }}
      onPickWord={(word) => setRan({ ...ran, word })}
      onClose={() => {
        setRan(null);
        setInserted('');
        typing.focus();
      }}
    />
  ) : slash ? (
    <SlashMenu slash={slash} onPick={(name) => run(slash, name)} />
  ) : tool === 'shape' ? (
    <ShapeBar song={song} cursor={cursor} tapped={tapped} transport={transport} onTap={() => openTool('tap')} onUntap={() => setTapped(null)} onClose={closeTool} />
  ) : tool === 'sounds' ? (
    <SoundsBar
      families={families}
      only={only}
      onOnly={setSoundPicked}
      onOff={() => {
        void updateSettings({ focusSounds: false });
        closeTool();
      }}
      onClose={closeTool}
    />
  ) : (
    <WritingBar
      song={song}
      change={change}
      transport={transport}
      settings={settings}
      updateSettings={updateSettings}
      typing={typing}
      tab={tab}
      onTab={setTab}
      onTool={(name) => run(untypedSlash(lyrics, cursor), name)}
      onVersions={onVersions}
      said={kept && kept.lyrics === lyrics ? `${kept.lines} ${kept.lines === 1 ? 'line is' : 'lines are'} in Scraps.` : null}
      onDone={done ? typing.stop : undefined}
    />
  );
  const inPanel =
    panel === 'deal' ? (
      <DealPanel
        song={song}
        cursor={cursor}
        onPut={(card) => {
          place((l, at) => putCard(l, at, card.text));
          closeTool();
        }}
        onClose={closeTool}
      />
    ) : panel === 'cut' ? (
      <CutUpPanel song={song} cursor={cursor} change={change} onClose={closeTool} />
    ) : panel === 'tap' ? (
      <TapPanel
        onDone={(shape) => {
          setTapped(shape);
          openTool('shape');
        }}
        onClose={() => openTool('shape')}
      />
    ) : null;

  return {
    view: on ? (
      <>
        {barOnKeyboard ? <InputAccessoryView nativeID={WRITING_BAR_ID}>{bar}</InputAccessoryView> : null}
        {inPanel || !barOnKeyboard ? <Docked>{inPanel ?? bar}</Docked> : null}
        {/* Over the page and not in its place, so the caret is where it was left when the time is up. */}
        <Modal visible={tool === 'timer'} presentationStyle="fullScreen" animationType="fade" onDismiss={typing.focus}>
          <NonstopPage
            onClose={(lines) => {
              setKept(lines > 0 ? { lines, lyrics } : null);
              closeTool();
            }}
          />
        </Modal>
      </>
    ) : null,
    tab,
    setTab: (next) => {
      closeAll();
      setTab(next);
    },
    submit: () => {
      if (!slash || cursor !== slash.end) return false;
      run(slash, slash.matches[0].name);
      return true;
    },
    focused: () => {
      if (barOnKeyboard && open.current !== null && PANELS.includes(open.current)) setTool(open.current === 'tap' ? 'shape' : null);
    },
    holding: () => open.current === 'timer' || (open.current !== null && PANELS.includes(open.current)),
    count: ran?.name === 'count',
    scheme: ran?.name === 'scheme',
    sounds: sounds ? { lines: sounds.lines, only } : null,
  };
}
