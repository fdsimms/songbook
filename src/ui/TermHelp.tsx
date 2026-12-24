import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { TERM_HELP, type TermId } from '../core/termHelp';
import { Group, Icon } from './kit';
import { dim, radius, size, space, useColors } from './theme';
import Animated from 'react-native-reanimated';
import { appear } from './motion';

/**
 * How an audio term says it has an explanation, and where the explanation opens. The mark is a small
 * round "i" right after the term; a tap opens the explanation in place, as a note under the term's
 * row, and a second tap shuts it. The wording is in src/core/termHelp.ts.
 *
 * `useTermHelp(term)` gives the two pieces separately, because the mark sits beside the term and the
 * explanation sits under its whole row: put `button` after the title and `panel` below the row. `extra`
 * adds a sentence about what is on screen now, after the fixed text. With no `term` both are null, so a component can take an optional `help` prop and pass it straight in.
 */
export function useTermHelp(term?: TermId, extra?: string | null, /** The mark's color where the page's gray wouldn't show. */ color?: string): { button: React.ReactNode; panel: React.ReactNode } {
  const explanation = term ? TERM_HELP[term] : undefined;
  return useNoteHelp(explanation?.name, explanation?.text, extra, color);
}

/**
 * The same mark and note for wording that isn't a term's: what the option picked on a row does, which
 * changes with the pick. With no `text` both are null, so a row with nothing to say for one choice
 * (Hiss: Off) shows no mark.
 */
export function useNoteHelp(name?: string, text?: string, extra?: string | null, color?: string): { button: React.ReactNode; panel: React.ReactNode } {
  const [open, setOpen] = useState(false);
  if (!name || !text) return { button: null, panel: null };
  return {
    button: <TermHelpButton name={name} open={open} color={color} onPress={() => setOpen((o) => !o)} />,
    panel: open ? <TermHelpNote text={extra ? `${text} ${extra}` : text} /> : null,
  };
}

/** The mark's height. A row whose mark comes and goes is this tall without it too, so nothing under it moves. */
export const MARK_SIZE = 22;

function TermHelpButton({ name, open, color, onPress }: { name: string; open: boolean; color?: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`About ${name}`}
      accessibilityState={{ expanded: open }}
      hitSlop={12}
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => ({ width: MARK_SIZE, height: MARK_SIZE, alignItems: 'center', justifyContent: 'center', opacity: pressed ? dim.pressed : 1 })}
    >
      <Icon name={open ? 'info.circle.fill' : 'info.circle'} color={color ?? (open ? c.ink : c.inkFaint)} size={17} fallback="ⓘ" />
    </Pressable>
  );
}

function TermHelpNote({ text }: { text: string }) {
  const c = useColors();
  return (
    <Animated.View entering={appear} style={{ backgroundColor: c.fill, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.smd }}>
      <Text style={{ color: c.ink, fontSize: size.small, lineHeight: size.small * 1.45 }}>{text}</Text>
    </Animated.View>
  );
}

/**
 * How to use what's on screen, behind one quiet line instead of written out under it every time: a tap on
 * the line opens the note, a second tap shuts it. For instructions a person reads once (what tapping a
 * lyric line does), not for a state or a warning, which stay in view.
 */
export function Tips({ title, text }: { title: string; text: string }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', minHeight: MARK_SIZE, cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
      >
        <Icon name={open ? 'info.circle.fill' : 'info.circle'} color={open ? c.ink : c.inkFaint} size={15} fallback="ⓘ" />
        <Text style={{ color: c.inkSoft, fontSize: size.small }}>{title}</Text>
      </Pressable>
      {open ? <TermHelpNote text={text} /> : null}
    </View>
  );
}

/**
 * A settings `Group` whose long explanation is behind a mark beside its title instead of in its footer.
 * `help` is the explanation; `footer` keeps only what has to stay in view (a state, or what to do now).
 * The group needs a `title`, since the mark sits beside it.
 */
export function HelpGroup({ help, ...group }: { help: { name: string; text: string } } & React.ComponentProps<typeof Group>) {
  const note = useNoteHelp(help.name, help.text);
  return <Group {...group} mark={note.button} note={note.panel} />;
}
