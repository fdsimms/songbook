import React from 'react';
import { InputAccessoryView, Platform, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SongAudio } from '../../modules/song-audio';
import { Button, Field, IconButton, TapToFocusInput } from './kit';
import { appear } from './motion';
import { radius, size, space, useColors } from './theme';

const ADD = 52;
const KEYBOARD_BAR = 'scrap-keyboard-bar';

/**
 * Writing a scrap down, at the top of Scraps: one box with Add beside it, and Tags once there's something to tag. While a
 * recording goes on, what's typed is saved with it, so Add waits. The screen's Record button is on the keyboard too while
 * one of the boxes is typed in, since the keyboard covers the bar it's in (RecordingBar.tsx). A Mac has no such keyboard.
 */
export function ScrapComposer({
  text,
  onText,
  tags,
  onTags,
  recording,
  starting,
  saving,
  adding,
  canRecord,
  onRecord,
  onAdd,
  inputRef,
}: {
  text: string;
  onText: (t: string) => void;
  tags: string;
  onTags: (t: string) => void;
  recording: boolean;
  /** Record was tapped and it hasn't begun yet. */
  starting: boolean;
  /** The recording that just stopped is still being saved. */
  saving: boolean;
  /** What was typed is being saved. */
  adding: boolean;
  canRecord: boolean;
  /** Starts a recording, or stops the one going and saves it. */
  onRecord: () => void;
  onAdd: () => void;
  inputRef: React.Ref<React.ComponentRef<typeof TextInput>>;
}) {
  const c = useColors();
  const accessory = canRecord && Platform.OS === 'ios' && !SongAudio?.onMac() ? KEYBOARD_BAR : undefined;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <TapToFocusInput
          ref={inputRef}
          value={text}
          onChangeText={onText}
          multiline
          placeholder={recording ? 'What you type while recording is saved with the recording.' : "A line or a title that isn't a song yet"}
          placeholderTextColor={c.inkFaint}
          accessibilityLabel="New scrap"
          inputAccessoryViewID={accessory}
          style={{ flex: 1, minHeight: 64, color: c.ink, fontSize: size.body, backgroundColor: c.fill, borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.smd }}
        />
        <IconButton icon="plus" label="Add" diameter={ADD} color={c.onAccent} background={c.accent} disabled={recording} busy={adding} onPress={onAdd} fallback="+" />
      </View>
      {text.trim() || tags || recording ? (
        <Animated.View entering={appear}>
          <Field label="Tags" optional value={tags} onChangeText={onTags} placeholder="e.g. title, chorus" autoCapitalize="none" autoCorrect={false} inputAccessoryViewID={accessory} />
        </Animated.View>
      ) : null}
      {accessory ? (
        <InputAccessoryView nativeID={accessory}>
          <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
            <Button title={recording ? 'Stop and save' : 'Record a scrap'} icon={recording ? 'stop.fill' : 'circle.fill'} kind="record" busy={starting && !recording} waiting={saving && !recording} onPress={onRecord} />
          </View>
        </InputAccessoryView>
      ) : null}
    </View>
  );
}
