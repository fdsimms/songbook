import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { failureText } from '../../core/failure';
import { UNTITLED } from '../../core/song';
import { useApp } from '../../state/AppState';
import { useInbox, type InboxAs } from '../../state/useInbox';
import { Body, Empty, Segmented } from '../kit';
import { HelpLabel } from '../song/EffectParts';
import { GhostText, Skeleton } from '../Skeleton';
import { SongChoiceList } from '../SongChoiceList';
import { size } from '../theme';

/** Picking the song a shared recording goes into. It's added as a take (on a track of its own, if picked), and the song opens. */
export function ImportPicker({ itemId }: { itemId: string }) {
  const router = useRouter();
  const { songs } = useApp();
  const { items, loaded, toSong } = useInbox();
  const [error, setError] = useState<string | null>(null);
  const [into, setInto] = useState<string | null>(null);
  const busy = into !== null;
  const [as, setAs] = useState<InboxAs>('take');
  const item = items.find((i) => i.id === itemId);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);

  async function pick(songId: string) {
    if (!item || busy) return;
    setInto(songId);
    setError(null);
    try {
      await toSong(item, songId, as);
      // Close this sheet, then open the song over the list (replacing would open the song as a sheet).
      // It may have been closed while this ran, and a second dismiss would take the screen under it.
      if (open.current) router.dismiss();
      router.push({ pathname: '/song/[id]', params: { id: songId, tab: as === 'track' ? 'layers' : 'takes' } });
    } catch (e) {
      setError(failureText("Couldn't add it.", e));
      setInto(null);
    }
  }

  // Nothing once the pick has added it and the sheet is closing.
  if (!item && busy) return null;
  if (!item && loaded) return <Empty title="This recording isn't waiting anymore" body="It may already be in a song." />;

  return (
    <SongChoiceList
      songs={songs}
      header={
        <>
          <HelpLabel
            name="Add as"
            text={
              as === 'track'
                ? 'A take on a track of its own, starting at the beginning of the song. For a track sent back from Logic, exported from the start of the project.'
                : as === 'reference'
                  ? "A reference is someone else's recording: the original of a cover, to learn it from, or a finished song to compare your mix with. It stays out of Share mix."
                  : undefined
            }
          >
            {item ? (
              <Body>Add "{item.name}" to:</Body>
            ) : (
              <Skeleton label="Loading the recording">
                <GhostText style={{ fontSize: size.body }}>Add "New Recording 12" to:</GhostText>
              </Skeleton>
            )}
          </HelpLabel>
          <Segmented
            options={[
              { value: 'take', label: 'As a take' },
              { value: 'track', label: 'On a new track' },
              { value: 'reference', label: 'As a reference' },
            ]}
            value={as}
            onChange={setAs}
          />
        </>
      }
      error={error}
      disabled={busy || !item}
      busyId={into}
      emptyTitle="No songs yet"
      labelFor={(s) => `Add to ${s.title.trim() || UNTITLED}`}
      onPick={(s) => void pick(s.id)}
    />
  );
}
