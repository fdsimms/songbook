import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ReturnStrip } from '../../core/mixer';
import { editTrack } from '../../core/song';
import { echoSendOf } from '../../core/songEcho';
import { sendOf } from '../../core/songReverb';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { dim, radius, size, space, tabular, trackColors, useColors, weight } from '../theme';
import { SendBar } from './SendBar';

/**
 * The middle of the song reverb's and song echo's strip (Mixer.tsx): the tracks that send to it and how much.
 * A tap on one changes its amount with the same bar the track's own strip has, or removes it, in the room
 * the list was in. While a track is dragged over the strip (SendDrag.tsx) `veil` says what dropping it does.
 * A send that a line over the song sets isn't a bar's to change, so it's listed and not tapped.
 */
export function SentFrom({ strip, song, change, height, veil }: { strip: ReturnStrip; song: Song; change: Change; height: number; veil: string | null }) {
  const c = useColors();
  const reverb = strip.kind === 'songReverb';
  const name = reverb ? 'Song reverb' : 'Song echo';
  const [editing, setEditing] = useState<string | null>(null);
  const shown = strip.from.slice(0, 4);
  const track = editing && strip.from.some((f) => f.id === editing) ? song.tracks.find((t) => t.id === editing) : undefined;
  const set = (id: string, value: number) => change((s) => editTrack(s, id, reverb ? { songReverbSend: value } : { songEchoSend: value }, new Date()));
  return (
    // Off, the sends are kept and not heard.
    <View style={{ height, gap: space.xxs, opacity: strip.on ? 1 : 0.4 }}>
      {track ? (
        <View style={{ flex: 1, justifyContent: 'space-between' }}>
          <SendBar
            name={track.name}
            amount={reverb ? sendOf(track) : echoSendOf(track)}
            color={trackColors[song.tracks.indexOf(track) % trackColors.length]}
            heard={strip.on}
            follows={false}
            onSet={(v) => {
              set(track.id, v);
              if (v === 0) setEditing(null);
            }}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${track.name} from the ${name}`}
              hitSlop={6}
              onPress={() => {
                set(track.id, 0);
                setEditing(null);
              }}
              style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}
            >
              <Text style={{ color: c.accent, fontSize: size.micro, lineHeight: 13, fontWeight: weight.semibold }}>Remove</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Done with ${track.name}'s send`} hitSlop={6} onPress={() => setEditing(null)} style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}>
              <Text style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 13 }}>Done</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <Text style={{ color: c.inkFaint, fontSize: size.micro, lineHeight: 12 }}>{strip.from.length > 0 ? 'Sent from' : 'No tracks sent to it'}</Text>
          {shown.map((f) => {
            const line = f.amount === 'Follows the line';
            return (
              <Pressable
                key={f.id}
                accessibilityRole="button"
                accessibilityLabel={`${f.name}, ${f.amount}${line ? '' : '. Change or remove it'}`}
                disabled={line}
                hitSlop={{ top: 2, bottom: 2 }}
                onPress={() => setEditing(f.id)}
                style={({ pressed }) => ({ flexDirection: 'row', justifyContent: 'space-between', gap: space.xxs, opacity: pressed ? dim.pressed : 1 })}
              >
                <Text numberOfLines={1} style={{ flexShrink: 1, color: c.inkSoft, fontSize: size.micro, lineHeight: 12 }}>
                  {f.name}
                </Text>
                <Text style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 12, ...tabular }}>{line ? 'Line' : f.amount}</Text>
              </Pressable>
            );
          })}
          {strip.from.length > shown.length ? <Text style={{ color: c.inkFaint, fontSize: size.micro, lineHeight: 12 }}>and {strip.from.length - shown.length} more</Text> : null}
        </>
      )}
      {veil ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: -2, right: -2, bottom: 0, paddingVertical: space.xsm, paddingHorizontal: space.xs, borderRadius: radius.sm, backgroundColor: c.accent }}>
          <Text style={{ color: c.onAccent, fontSize: size.micro, lineHeight: 13, fontWeight: weight.semibold, textAlign: 'center' }}>{veil}</Text>
        </View>
      ) : null}
    </View>
  );
}
