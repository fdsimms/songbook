import React from 'react';
import { View } from 'react-native';
import { cleansAnything } from '../../core/clean';
import { PREVIEW_ABOUT, type Stretch } from '../../core/cleanPreview';
import type { CleanSettings } from '../../core/types';
import { cleanUnavailable } from '../../state/clean';
import type { Storage } from '../../state/storage';
import { useCleanPreview, type Hearing } from '../../state/useCleanPreview';
import { Body, Button, Segmented } from '../kit';
import { HelpLabel, SubLabel } from './EffectParts';
import { space } from '../theme';

/**
 * Hear it: a few seconds of a recording with Clean up's settings as they are now, played again and
 * again, with Before and After to switch between while it plays (src/state/useCleanPreview.ts).
 * Changing a chip above it while it plays makes the After again. `path` is the recording heard (null
 * while there isn't one), `db` how far it's turned up as it plays (`Take.db`, so Before sounds as the take does), `within` the parts of it that clips play (null for all of it), and `refusal` is why the recording can't be cleaned (`cleanRefusal`), and `disabled` is while the song is busy recording or being made.
 */
export function CleanPreview({ path, within, name, db, settings, storage, disabled, refusal: why }: { path: string | null; within: readonly Stretch[] | null; name: string; db: number | undefined; settings: CleanSettings; storage: Storage | null; disabled: boolean; refusal: string | null }) {
  const preview = useCleanPreview(path, within, name, db, settings, storage);
  const refusal = cleanUnavailable() ?? why;
  const nothing = !cleansAnything(settings);
  return (
    <View style={{ gap: space.sm }}>
      <HelpLabel name="Preview" text={PREVIEW_ABOUT}>
        <SubLabel>Preview</SubLabel>
      </HelpLabel>
      {preview.hearing ? (
        <>
          <Segmented<Hearing> options={[{ value: 'before', label: 'Before' }, { value: 'after', label: 'After' }]} value={preview.hearing} onChange={(h) => void preview.pick(h)} />
          <View style={{ flexDirection: 'row' }}>
            <Button title="Stop" icon="stop.fill" onPress={() => void preview.stop()} />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <Button title="Hear it" icon="play.fill" busy={preview.preparing} disabled={!!refusal || nothing || !path || !storage || disabled || preview.preparing} onPress={() => void preview.start('after')} />
        </View>
      )}
      {preview.message ?? refusal ? <Body soft>{preview.message ?? refusal}</Body> : null}
    </View>
  );
}
