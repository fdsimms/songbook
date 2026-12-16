import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayKeyOf, longDay } from '../../core/dates';
import { adoptDraft } from '../../core/drafts';
import { failureText } from '../../core/failure';
import { letteredSections, parseLine } from '../../core/chords';
import { diffSummary, lineDiff } from '../../core/lineDiff';
import { restoreLyrics, versionDay, type LyricsVersion } from '../../core/lyricsHistory';
import { newSavedLyrics, type SavedLyrics } from '../../core/savedLyrics';
import type { Song } from '../../core/types';
import { useApp } from '../../state/AppState';
import type { Change } from '../../state/useSong';
import { LyricsFont } from '../AppFont';
import { Body, Button, Icon, Label } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { BigTitle, HeaderButton } from '../ScreenHeader';
import { SheetModal } from '../SheetModal';
import { lyricSize, radius, size, space, useColors, weight } from '../theme';

/** One version of the lyrics Compare can show: the main lyrics, a draft, a saved version or a day's copy. */
export interface LyricsChoice {
  /** "main", "draft:<id>", "saved:<id>" or "kept:<id>". */
  key: string;
  name: string;
  lyrics: string;
}

/** The day a day's copy is named by: when those lyrics were last changed. */
export function keptDay(v: LyricsVersion): string {
  return longDay(dayKeyOf(new Date(v.asOf))) ?? longDay(versionDay(v)) ?? v.id;
}

/**
 * Everything the Lyrics pane's versions share: the copies kept each day and the versions saved under a
 * name (read from the song's folder, again after each save), keeping the main lyrics before replacing
 * them, and the Compare sheet. `song` and `change` are the song's own, never a draft's view of it: a
 * restore or a draft being used replaces the main lyrics.
 */
export function useLyricsVersions({ song, change, saves, onLeaveDraft }: { song: Song; change: Change; saves: number; onLeaveDraft: () => void }) {
  const { storage } = useApp();
  const [kept, setKept] = useState<LyricsVersion[] | null>(null);
  const [saved, setSaved] = useState<SavedLyrics[] | null>(null);
  const [comparing, setComparing] = useState<{ from: string; to: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!storage) return;
    let current = true;
    storage.library
      .lyricsVersions(song.id)
      .then((v) => current && setKept(v))
      .catch(() => current && setKept([]));
    storage.library
      .savedLyrics(song.id)
      .then((v) => current && setSaved(v))
      .catch(() => current && setSaved([]));
    return () => {
      current = false;
    };
  }, [storage, song.id, saves]);

  const main: LyricsChoice = { key: 'main', name: song.drafts?.length ? 'Main lyrics' : 'Now', lyrics: song.lyrics };
  const choices: LyricsChoice[] = [
    main,
    ...(song.drafts ?? []).map((d) => ({ key: `draft:${d.id}`, name: d.name, lyrics: d.lyrics })),
    ...(saved ?? []).map((v) => ({ key: `saved:${v.id}`, name: v.name, lyrics: v.lyrics })),
    ...(kept ?? []).map((v) => ({ key: `kept:${v.id}`, name: `As of ${keptDay(v)}`, lyrics: v.lyrics })),
  ];

  /** Keeps the main lyrics in History before they're replaced; false (with the reason shown) when that failed, so nothing is replaced. */
  async function keepMain(): Promise<boolean> {
    if (!storage) return false;
    try {
      // The lyrics being replaced are kept first, so nothing is lost even after the app closes.
      setKept(await storage.library.keepBeforeRestore(song));
      return true;
    } catch (e) {
      setNote(failureText("Couldn't keep the current lyrics, so nothing was changed.", e));
      return false;
    }
  }

  async function restore(lyrics: string) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      if (!(await keepMain())) return;
      change((s) => restoreLyrics(s, { lyrics }, new Date()), { now: true });
      setNote('Restored. Undo puts the lyrics back.');
      setComparing(null);
    } finally {
      setBusy(false);
    }
  }

  async function adopt(id: string) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      if (!(await keepMain())) return;
      change((s) => adoptDraft(s, id, new Date()), { now: true });
      setNote('These are the main lyrics now. The ones they replaced are in History, and Undo puts them back.');
      setComparing(null);
      onLeaveDraft();
    } finally {
      setBusy(false);
    }
  }

  async function saveVersion(name: string): Promise<boolean> {
    if (!storage || busy) return false;
    setBusy(true);
    setNote(null);
    try {
      await storage.library.saveLyrics(song.id, newSavedLyrics(name, song.lyrics, new Date()));
      setSaved(await storage.library.savedLyrics(song.id));
      return true;
    } catch (e) {
      setNote(failureText("Couldn't save these lyrics.", e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function deleteSaved(v: SavedLyrics) {
    const remove = async () => {
      if (!storage) return;
      setNote(null);
      try {
        await storage.library.deleteSavedLyrics(song.id, v.id);
        setSaved(await storage.library.savedLyrics(song.id));
      } catch (e) {
        setNote(failureText(`Couldn't delete ${v.name}.`, e));
      }
    };
    if (Platform.OS === 'web') return void remove();
    Alert.alert(`Delete ${v.name}?`, "The lyrics now stay as they are. A saved version can't be brought back once it's deleted.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove() },
    ]);
  }

  /** What the Compare sheet offers for two versions: restoring an earlier one, or using a draft, when the other is the main lyrics. */
  function actionFor(from: LyricsChoice, to: LyricsChoice): { title: string; onPress: () => void } | null {
    const other = from.key === 'main' ? to : to.key === 'main' ? from : null;
    if (!other || other.key === 'main') return null;
    if (other.key.startsWith('draft:')) return { title: 'Use this draft', onPress: () => void adopt(other.key.slice('draft:'.length)) };
    if (to.key === 'main') return { title: `Restore ${other.name}`, onPress: () => void restore(other.lyrics) };
    return null;
  }

  const sheet = (
    <CompareLyrics
      open={comparing !== null}
      onClose={() => setComparing(null)}
      choices={choices}
      from={choices.find((x) => x.key === comparing?.from) ?? main}
      to={choices.find((x) => x.key === comparing?.to) ?? main}
      onPick={(side, key) => comparing && setComparing({ ...comparing, [side]: key })}
      action={(from, to) => actionFor(from, to)}
      busy={busy}
      note={note}
    />
  );

  return {
    available: !!storage,
    kept,
    saved,
    busy,
    note,
    setNote,
    restore,
    adopt,
    saveVersion,
    deleteSaved,
    /** Opens Compare on two versions, by key. */
    compare: (from: string, to: string) => {
      setNote(null);
      setComparing({ from, to });
    },
    sheet,
  };
}

export type LyricsVersions = ReturnType<typeof useLyricsVersions>;

/**
 * Two versions of the lyrics side by side in one list (src/core/lineDiff.ts): lines taken out struck
 * through, lines added marked, the rest as they are, with each side picked from every version there is.
 */
function CompareLyrics({
  open,
  onClose,
  choices,
  from,
  to,
  onPick,
  action,
  busy,
  note,
}: {
  open: boolean;
  onClose: () => void;
  choices: LyricsChoice[];
  from: LyricsChoice;
  to: LyricsChoice;
  onPick: (side: 'from' | 'to', key: string) => void;
  action: (from: LyricsChoice, to: LyricsChoice) => { title: string; onPress: () => void } | null;
  busy: boolean;
  note: string | null;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const diff = open ? lineDiff(from.lyrics, to.lyrics) : [];
  const lettered = letteredSections(to.lyrics) || letteredSections(from.lyrics);
  const act = action(from, to);
  return (
    <SheetModal visible={open} onClose={onClose}>
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <BigTitle>Compare lyrics</BigTitle>
          </View>
          <HeaderButton icon="checkmark" label="Done" onPress={onClose} fallback="✓" />
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <SidePicker label="From" choice={from} choices={choices} onPick={(key) => onPick('from', key)} />
          <SidePicker label="To" choice={to} choices={choices} onPick={(key) => onPick('to', key)} />
        </View>
        <Body soft>{diffSummary(diff)}</Body>
        {note ? <Body soft>{note}</Body> : null}
        <LyricsFont>
          <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: radius.md, paddingVertical: space.sm }}>
            {diff.map((line, i) => {
              const parsed = parseLine(line.text, lettered);
              const removed = line.kind === 'removed';
              const added = line.kind === 'added';
              const mark = removed ? '\u2212' : added ? '+' : ' ';
              return (
                <View
                  key={i}
                  accessible
                  accessibilityLabel={`${removed ? 'Taken out: ' : added ? 'Added: ' : ''}${line.text || 'Blank line'}`}
                  style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, paddingVertical: 2, backgroundColor: added ? c.accentSoft : 'transparent', minHeight: parsed.kind === 'blank' ? space.md : undefined }}
                >
                  <Text style={{ width: 12, color: added ? c.accent : c.inkFaint, fontSize: lyricSize, lineHeight: lyricSize * 1.4 }}>{mark}</Text>
                  {parsed.kind === 'section' ? (
                    <Text style={{ flex: 1, color: removed ? c.inkFaint : c.inkSoft, fontSize: size.small, fontWeight: weight.semibold, textTransform: 'uppercase', letterSpacing: 0.6, lineHeight: lyricSize * 1.4, textDecorationLine: removed ? 'line-through' : 'none' }}>
                      {parsed.name}
                    </Text>
                  ) : (
                    <Text style={{ flex: 1, color: removed ? c.inkFaint : c.ink, fontSize: lyricSize, lineHeight: lyricSize * 1.4, textDecorationLine: removed ? 'line-through' : 'none' }}>{line.text}</Text>
                  )}
                </View>
              );
            })}
            {diff.length === 0 ? <Body soft style={{ paddingHorizontal: space.md }}>Both are blank.</Body> : null}
          </View>
        </LyricsFont>
        {act ? <Button title={act.title} kind="primary" disabled={busy} onPress={act.onPress} /> : null}
      </ScrollView>
    </SheetModal>
  );
}

/** One side of Compare: what it shows, tapped to pick another version. */
function SidePicker({ label, choice, choices, onPick }: { label: string; choice: LyricsChoice; choices: LyricsChoice[]; onPick: (key: string) => void }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, gap: space.xs }}>
      <Label>{label}</Label>
      <MoreMenu
        label={`${label}: ${choice.name}`}
        title={`Compare ${label.toLowerCase()}`}
        items={choices.map((x) => ({ title: x.name, onPress: () => onPick(x.key), disabled: x.key === choice.key }))}
        trigger={(show) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${choice.name}`}
            accessibilityHint="Picks another version"
            onPress={show}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 })}
          >
            <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.body }}>
              {choice.name}
            </Text>
            <Icon name="chevron.down" color={c.inkFaint} size={14} fallback="⌄" />
          </Pressable>
        )}
      />
    </View>
  );
}
