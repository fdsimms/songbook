import React, { useEffect, useRef, useState } from 'react';
import { Alert, Platform, View, type AccessibilityActionEvent } from 'react-native';
import { whereDeletedGo } from '../core/deleted';
import { editScrapPlay, type ScrapPlayChanges } from '../core/scrapPlay';
import { editScrap, refilledFields, scrapFields, typedChanges, type Scrap } from '../core/scraps';
import { Button, Field, Notice } from './kit';
import { SelectionDot } from './RowSelection';
import { SCRAP_CORNER, ScrapFace, useScrapLook } from './ScrapFace';
import { ScrapPlay } from './ScrapPlay';
import { ShareScrap } from './ShareScrap';
import { StartSongFromScrap } from './StartSongFromScrap';
import { dim, space, useColors, useWideScale } from './theme';

const PLAY = { play: 'Play the recording', playing: 'Pause the recording', icon: 'pause.fill', fallback: '❚❚' } as const;

/**
 * A scrap on the Scraps tab: its block (`ScrapFace`), with Start a song at the end of its first row. Tapping the words
 * opens it in place, with its words, tags and how it's played to change under the block, then Start a song, Share and Delete.
 */
export function ScrapBlock({
  scrap,
  now,
  open,
  onToggle,
  playing,
  starting,
  playhead,
  onPlay,
  canPlay,
  onSave,
  onDelete,
  removing,
  selecting,
  picked,
  onPick,
  onStartSelecting,
}: {
  scrap: Scrap;
  now: Date;
  open: boolean;
  onToggle: () => void;
  playing: boolean;
  /** Play was tapped and it isn't heard yet: its file may be coming from iCloud. */
  starting: boolean;
  /** Seconds into the recording while it plays, null otherwise. */
  playhead: number | null;
  onPlay: () => void;
  canPlay: boolean;
  onSave: (s: Scrap, base: Scrap) => void;
  onDelete: () => void;
  /** Being deleted with others: what's typed is dropped with it rather than saved on the way out. */
  removing: boolean;
  /** Picking scraps to delete together: the dot replaces Start a song, and a tap picks instead of opening the scrap. */
  selecting: boolean;
  picked: boolean;
  onPick: () => void;
  /** Starts picking with this scrap; absent while recording. */
  onStartSelecting?: () => void;
}) {
  const c = useColors();
  const look = useScrapLook(scrap);
  const wide = useWideScale();
  // The words are what's tapped, but the whole block answers, as a take's does.
  const [pressing, setPressing] = useState(false);
  const [text, setText] = useState(scrap.text);
  const [tagsText, setTagsText] = useState(() => scrapFields(scrap).tagsText);
  /** The scrap the fields were last filled from, so what's typed is told from what another device changed. */
  const filled = useRef(scrap);
  const [startError, setStartError] = useState<string | null>(null);

  const latest = useRef({ text, tagsText, scrap, onSave });
  latest.current = { text, tagsText, scrap, onSave };
  const deleted = useRef(false);
  if (removing) deleted.current = true;
  /**
   * Saves what's typed in both fields, as one change. A scrap with no recording keeps its words rather
   * than going blank (`keptWords`).
   */
  const save = useRef(() => {
    const { text: typed, tagsText: typedTags, scrap: s, onSave: put } = latest.current;
    const { text: words, tags } = typedChanges(filled.current, { text: typed, tagsText: typedTags });
    const keptWords = !typed.trim() && !s.audio;
    const changes = { ...(words !== undefined && words !== s.text && !keptWords ? { text: words } : {}), ...(tags && tags.join(',') !== s.tags.join(',') ? { tags } : {}) };
    const next = Object.keys(changes).length > 0 ? editScrap(s, changes, new Date()) : s;
    if (!deleted.current && next !== s) put(next, s);
    return { keptWords, tags: next.tags, scrap: next };
  }).current;
  // Saved when a field is left, and when the fields go away without being left: the row closed with
  // the keyboard still up, or the screen left. (Not for a scrap just deleted, which the save would bring back.)
  // Changed since the fields were filled: saved here, or changed on another device and read again.
  useEffect(() => {
    if (filled.current === scrap) return;
    const { text: typed, tagsText: typedTags } = latest.current;
    const now = refilledFields(filled.current, scrap, { text: typed, tagsText: typedTags });
    filled.current = scrap;
    setText(now.text);
    setTagsText(now.tagsText);
  }, [scrap]);
  function saveText() {
    if (save().keptWords) setText(scrap.text);
  }
  function saveTags() {
    setTagsText(save().tags.join(', '));
  }
  useEffect(() => () => void save(), [save]);

  function confirmDelete() {
    const remove = () => {
      deleted.current = true;
      onDelete();
    };
    if (Platform.OS === 'web') return remove();
    Alert.alert('Delete this scrap?', whereDeletedGo(1), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);
  }

  const fresh = () => save().scrap;
  return (
    // The surface behind an open one's fields, so none of its color shows around their corners.
    <View style={{ borderRadius: SCRAP_CORNER, overflow: 'hidden', backgroundColor: open ? c.surface : undefined, transform: [{ scale: pressing && !open ? dim.squeeze : 1 }] }}>
      <ScrapFace
        scrap={scrap}
        look={look}
        now={now}
        lines={open ? undefined : 3}
        playing={playing}
        starting={starting && !playing}
        playhead={playhead}
        canPlay={canPlay}
        onPlay={onPlay}
        playLabel={PLAY}
        onPress={() => {
          if (selecting) return onPick();
          if (open) saveTags();
          onToggle();
        }}
        onPressing={setPressing}
        accessibility={
          selecting
            ? { accessibilityRole: 'checkbox', accessibilityState: { checked: picked } }
            : {
                accessibilityState: { expanded: open },
                accessibilityHint: open ? 'Hides what you can change' : 'Shows what you can change',
                // The swipe has no equivalent for VoiceOver, so the same thing is an action on the scrap.
                accessibilityActions: !open && onStartSelecting ? [{ name: 'select', label: 'Select to delete' }] : undefined,
                onAccessibilityAction: (e: AccessibilityActionEvent) => e.nativeEvent.actionName === 'select' && onStartSelecting?.(),
              }
        }
        chevron={selecting ? undefined : open ? 'up' : 'down'}
        right={
          selecting ? (
            <View style={{ width: Math.round(44 * wide), height: Math.round(44 * wide), alignItems: 'center', justifyContent: 'center' }}>
              <SelectionDot picked={picked} onColor={look.bright} />
            </View>
          ) : (
            <StartSongFromScrap look={look} latest={fresh} onSave={onSave} disabled={removing} onError={setStartError} />
          )
        }
      />
      {startError ? <Notice text={startError} onDismiss={() => setStartError(null)} /> : null}
      {open ? (
        <View style={{ padding: space.md, gap: space.md }}>
          <Field label="Words" optional={!!scrap.audio} value={text} onChangeText={setText} onBlur={saveText} multiline />
          <Field label="Tags" optional value={tagsText} onChangeText={setTagsText} onBlur={saveTags} placeholder="e.g. title, chorus" autoCapitalize="none" autoCorrect={false} />
          <ScrapPlay
            scrap={scrap}
            edit={(changes: ScrapPlayChanges) => {
              const now = fresh();
              onSave(editScrapPlay(now, changes, new Date()), now);
            }}
          />
          <View style={{ gap: space.sm }}>
            <StartSongFromScrap latest={fresh} onSave={onSave} disabled={removing} onError={setStartError} />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <ShareScrap latest={fresh} onError={setStartError} style={{ flex: 1 }} />
              <Button title="Delete" icon="trash" kind="danger" onPress={confirmDelete} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
