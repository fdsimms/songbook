import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { sendLabel } from '../../core/lines';
import { sendFromTypedPercent } from '../../core/typedValue';
import { size, tabular, useColors } from '../theme';
import { TypedReadout } from '../TypedValue';
import { SendSlider } from './SendSlider';

/** A send's amount as a short bar under its name, in the track's color: a tap or a drag on the bar sets it, and so does typing in its readout. */
export function SendBar({ name, amount, color, heard, follows, onSet }: { name: string; amount: number; color: string; /** A line sets it, so it can't be set here. */ follows: boolean; onSet: (value: number) => void; /** False while the song reverb or echo it goes to is off: kept, and not heard. */ heard: boolean }) {
  const c = useColors();
  // What the finger has it at while it is down, so the readout follows the bar.
  const [live, setLive] = useState(amount);
  useEffect(() => setLive(amount), [amount]);
  const value = follows ? 'Line' : sendLabel(live);
  return (
    <View style={{ opacity: heard ? 1 : 0.4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text accessible={false} style={{ color: c.inkSoft, fontSize: size.micro, lineHeight: 12 }}>
          {name}
        </Text>
        <TypedReadout
          label={`${name} send`}
          unit="%"
          shown={value}
          initial={String(Math.round(live * 100))}
          disabled={follows}
          onCommit={(p) => onSet(sendFromTypedPercent(p))}
          textStyle={{ color: live > 0 ? c.ink : c.inkFaint, fontSize: size.micro, lineHeight: 12, ...tabular }}
        />
      </View>
      <SendSlider
        label={`${name} send`}
        amount={live}
        color={color}
        follows={follows}
        accessibilityValue={`${value}${heard ? '' : `, not heard while the song ${name.toLowerCase()} is off`}`}
        onLive={setLive}
        onDone={onSet}
      />
    </View>
  );
}
