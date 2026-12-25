import React from 'react';
import { Text, View } from 'react-native';
import { unreadFilesText } from '../../core/failure';
import { savedIdOf, savedPick, type NewTrackSound } from '../../core/newTrackSound';
import { SOUND_NAME, type StartingSound } from '../../core/sounds';
import type { Settings } from '../../core/types';
import type { Storage } from '../../state/storage';
import { useSavedSounds } from '../../state/useSavedSounds';
import { MenuPill } from '../MenuPill';
import { radius, size, space, useColors } from '../theme';
import { useLifted, type ClipLift } from './ClipLift';
import { soundItems } from './SoundMenu';
import { NEW_ROW_H } from './TrackHeader';

/**
 * The New track row beside its header: where the next recording goes, and the Sound button, for the sound it's
 * heard through and starts with (src/core/newTrackSound.ts). It lies over the end of the timeline, not in it, so the
 * button stays in view as the timeline scrolls. A recording going on the new track draws its red in the lane
 * under this, so then only the button is left (`growing`). It makes way for a clip lifted off a track, which can be
 * dropped here (ClipLift.tsx).
 */
export function NewTrackSlot({ lift, armed, growing, disabled, settings, storage, onPick }: { lift: ClipLift; armed: boolean; growing: boolean; disabled: boolean; settings: Pick<Settings, 'newTrackSound' | 'monitor'>; storage: Storage | null; onPick: (pick: NewTrackSound | null) => void }) {
  const c = useColors();
  const { sounds, unreadable } = useSavedSounds(storage);
  const lifted = useLifted(lift);
  const pick = settings.newTrackSound;
  const saved = sounds.find((s) => s.id === savedIdOf(pick)) ?? null;
  // One of the owner's own that's been deleted since leaves the next track as recorded, so that's what it says.
  const sound = savedIdOf(pick) === null ? (pick as StartingSound | null) : null;
  const now = saved ? saved.name : sound ? SOUND_NAME[sound] : 'As recorded';
  const heard = settings.monitor ? 'Heard in wired headphones as you record, and on the track afterward.' : 'The new track starts with it. To hear it as you record, turn on Hear yourself while recording in Settings.';
  if (lifted) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: NEW_ROW_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.sm, paddingLeft: space.lg, paddingRight: space.smd }}>
      {growing ? null : (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', top: space.xsm, bottom: space.xsm, left: space.sm, right: space.sm, borderRadius: radius.sm, backgroundColor: c.fill }} />
          <Text pointerEvents="none" numberOfLines={2} style={{ flex: 1, color: c.inkFaint, fontSize: size.tiny, lineHeight: Math.round(size.tiny * 1.25) }}>
            {armed ? 'Recording goes on a new track' : 'Record on a new track'}
          </Text>
        </>
      )}
      <MenuPill
        text={now}
        label={`Sound of the new track: ${now}`}
        title="Sound"
        message={[heard, ...(unreadable > 0 ? [unreadFilesText(unreadable, 'saved sound')] : [])].join(' ')}
        background={c.raised}
        disabled={disabled}
        items={soundItems({ sounds, sound, saved: saved?.id ?? null, disabled: !storage, onPick, onSaved: (id) => onPick(savedPick(id)) })}
      />
    </View>
  );
}
