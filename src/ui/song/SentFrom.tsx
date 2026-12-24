import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ReturnStrip } from '../../core/mixer';
import { editTrack } from '../../core/song';
import { echoSendOf } from '../../core/songEcho';
import { sendOf } from '../../core/songReverb';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { dim, size, space, tabular, useColors, weight } from '../theme';
import { KnobCell, sendCell, SendKnob } from './Knob';

/**
 * Beside the song reverb's and song echo's fader on their strips (Mixer.tsx): the tracks that send to it and how
 * much. A tap on one changes its amount with the same knob the track's own strip has, or removes it, in the room
 * the list was in. A send that a line over the song sets isn't a knob's to change, so it's listed and not tapped.
 */
export function SentFrom({ strip, song, change }: { strip: ReturnStrip; song: Song; change: Change }) {
  const c = useColors();
  const reverb = strip.kind === 'songReverb';
  const name = reverb ? 'Song reverb' : 'Song echo';
  const send = reverb ? 'Reverb' : 'Echo';
  const [editing, setEditing] = useState<string | null>(null);
  const shown = strip.from.slice(0, 4);
  const track = editing && strip.from.some((f) => f.id === editing) ? song.tracks.find((t) => t.id === editing) : undefined;
  const set = (id: string, value: number) => {
    change((s) => editTrack(s, id, reverb ? { songReverbSend: value } : { songEchoSend: value }, new Date()));
    // Turned all the way down, it's no longer sent here.
    if (value === 0) setEditing(null);
  };
  const amount = track ? (reverb ? sendOf(track) : echoSendOf(track)) : 0;
  const line = { fontSize: size.micro, lineHeight: 12 };
  return (
    // Off, the sends are kept and not heard.
    <View style={{ flex: 1, gap: space.xs, opacity: strip.on ? 1 : 0.4 }}>
      {track ? (
        <View style={{ flex: 1, justifyContent: 'space-around', alignItems: 'center' }}>
          <KnobCell name={track.name} {...sendCell(track, send, amount, false, (v) => set(track.id, v))}>
            <SendKnob track={track} name={send} amount={amount} heard={strip.on} follows={false} onSet={(v) => set(track.id, v)} />
          </KnobCell>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${track.name} from the ${name}`} hitSlop={8} onPress={() => set(track.id, 0)} style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}>
            <Text style={{ ...line, color: c.ink, fontWeight: weight.semibold }}>Remove</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Done with ${track.name}'s send`} hitSlop={8} onPress={() => setEditing(null)} style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}>
            <Text style={{ ...line, color: c.inkSoft }}>Done</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Text style={{ ...line, color: c.inkFaint }}>{strip.from.length > 0 ? 'Sent from' : 'No tracks sent to it'}</Text>
          {shown.map((f) => {
            const follows = f.amount === 'Follows the line';
            return (
              <Pressable
                key={f.id}
                accessibilityRole="button"
                accessibilityLabel={`${f.name}, ${f.amount}${follows ? '' : '. Change or remove it'}`}
                disabled={follows}
                hitSlop={{ top: 2, bottom: 2 }}
                onPress={() => setEditing(f.id)}
                style={({ pressed }) => ({ opacity: pressed ? dim.pressed : 1 })}
              >
                <Text numberOfLines={1} style={{ ...line, color: c.ink }}>
                  {f.name}
                </Text>
                <Text style={{ ...line, color: c.inkSoft, ...tabular }}>{follows ? 'Line' : f.amount}</Text>
              </Pressable>
            );
          })}
          {strip.from.length > shown.length ? <Text style={{ ...line, color: c.inkFaint }}>and {strip.from.length - shown.length} more</Text> : null}
        </>
      )}
    </View>
  );
}
