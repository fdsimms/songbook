import React from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

/** Text that says how it wrapped: how many characters are on each row, and how far down the row is. */
export function RowsText({ style, onRows, children }: { style: StyleProp<TextStyle>; onRows: (rows: { length: number; y: number }[]) => void; children: React.ReactNode }) {
  return (
    <Text style={style} onTextLayout={(e) => onRows(e.nativeEvent.lines.map((l) => ({ length: l.text.length, y: l.y })))}>
      {children}
    </Text>
  );
}
