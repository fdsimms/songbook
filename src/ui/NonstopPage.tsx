import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { failureText } from '../core/failure';
import { NONSTOP_MINUTES, linesWritten, onlyAdded, secondsLeft } from '../core/nonstop';
import { newScrap } from '../core/scraps';
import { formatTime } from '../core/timeline';
import { loadNonstop, saveNonstop } from '../state/storage';
import { useScraps } from '../state/useScraps';
import { Button, Notice, tap } from './kit';
import { SelectionDot } from './RowSelection';
import { announce } from './announce';
import { dim, pageSize, size, space, tabular, useColors, weight } from './theme';

/** How often what's written goes to a file, which the page opens with next time if the app is closed before its lines are picked. */
const SAVE_MS = 2000;
/** How often the clock is looked at: often enough that a second is never seen to be skipped. */
const TICK_MS = 250;

/**
 * Writing without stopping (src/core/nonstop.ts), full screen: pick how long, write on an empty page where nothing
 * can be deleted until the time is up, then pick the lines worth keeping, which go to Scraps. Opened by Timer in Focus
 * writing's Tools and from Scraps. `onClose` is told how many lines went to Scraps.
 */
export function NonstopPage({ onClose }: { onClose: (kept: number) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { save } = useScraps();
  const [step, setStep] = useState<'choose' | 'write' | 'pick'>('choose');
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(0);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The lines saved so far, so a second try after a failure doesn't save them twice. */
  const kept = useRef(0);
  const [gone, setGone] = useState<readonly string[]>([]);
  const lines = linesWritten(text).filter((l) => !gone.includes(l));
  const left = secondsLeft(endsAt, now);
  /** Whether these lines are from a time the app was closed before any were picked. */
  const [fromBefore, setFromBefore] = useState(false);
  const latest = useRef({ step, text });
  latest.current = { step, text };

  useEffect(() => {
    let here = true;
    loadNonstop().then(
      (before) => {
        if (!here || latest.current.step !== 'choose' || linesWritten(before ?? '').length === 0) return;
        setText(before!);
        setFromBefore(true);
        setStep('pick');
      },
      () => undefined,
    );
    return () => void (here = false);
  }, []);
  // Best effort: the page itself still holds what's written.
  useEffect(() => {
    if (step !== 'write') return;
    let saved = '';
    const keep = setInterval(() => {
      if (latest.current.text === saved) return;
      saved = latest.current.text;
      saveNonstop(saved).catch(() => undefined);
    }, SAVE_MS);
    return () => clearInterval(keep);
  }, [step]);
  const waiting = step === 'pick' ? lines.join('\n') : null;
  useEffect(() => {
    if (waiting !== null) saveNonstop(waiting).catch(() => undefined);
  }, [waiting]);
  const close = () => {
    saveNonstop('').catch(() => undefined);
    onClose(kept.current);
  };

  useEffect(() => {
    if (step !== 'write') return;
    const tick = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(tick);
  }, [step]);
  useEffect(() => {
    if (step !== 'write' || left > 0) return;
    announce('Time is up');
    setStep('pick');
  }, [step, left]);

  const start = (minutes: number) => {
    const at = Date.now();
    setNow(at);
    setEndsAt(at + minutes * 60_000);
    setStep('write');
  };
  const put = async () => {
    setSaving(true);
    setError(null);
    try {
      for (const line of lines.filter((l) => picked.includes(l))) {
        await save(newScrap(line, [], new Date()), null);
        kept.current++;
        setGone((g) => [...g, line]);
      }
      close();
    } catch (e) {
      // What's left stays here to try again.
      setError(failureText("Couldn't save the scrap.", e));
      setSaving(false);
    }
  };
  const count = lines.filter((l) => picked.includes(l)).length;
  const column = { width: '100%', maxWidth: 720, alignSelf: 'center' } as const;
  return (
    <KeyboardAvoidingView accessibilityViewIsModal behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
      <View style={[column, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, minHeight: 56, paddingHorizontal: space.xl }]}>
        <Text accessibilityRole="header" style={[{ flexShrink: 1, color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }, step === 'write' ? tabular : null]}>
          {step === 'choose' ? 'Write without stopping' : step === 'write' ? formatTime(left) : lines.length > 0 ? 'Keep any of these?' : 'Nothing written'}
        </Text>
        {step === 'choose' ? <Button title="Cancel" onPress={() => onClose(0)} /> : step === 'write' ? <Button title="Stop" onPress={() => setStep('pick')} /> : null}
      </View>
      {step === 'choose' ? (
        <View style={[column, { paddingHorizontal: space.xl, gap: space.lg }]}>
          <Text style={{ color: c.inkSoft, fontSize: size.body, lineHeight: size.body * 1.5 }}>Keep typing until the time is up. You can't delete anything while it runs. After that, pick the lines to put in Scraps.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {NONSTOP_MINUTES.map((m) => (
              <Button key={m} title={`${m} minutes`} kind="primary" onPress={() => start(m)} />
            ))}
          </View>
        </View>
      ) : step === 'write' ? (
        <>
          <TextInput
            value={text}
            onChangeText={(next) => setText((before) => onlyAdded(before, next))}
            autoFocus
            multiline
            placeholder="Start typing"
            placeholderTextColor={c.inkFaint}
            selectionColor={c.accent}
            accessibilityLabel="What you write"
            style={[column, { flex: 1, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl, color: c.ink, fontSize: pageSize, lineHeight: pageSize * 1.6, textAlignVertical: 'top' }]}
          />
          <Text style={[column, { color: c.inkSoft, fontSize: size.small, paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.sm + insets.bottom }]}>Delete doesn't work until the time is up.</Text>
        </>
      ) : (
        <>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={[column, { paddingHorizontal: space.xl, paddingBottom: space.lg }]}>
            {fromBefore ? <Text style={{ color: c.inkSoft, fontSize: size.body, lineHeight: size.body * 1.5, paddingBottom: space.sm }}>You wrote these last time, and Tinpan closed before you picked any.</Text> : null}
            {lines.map((line) => {
              const on = picked.includes(line);
              return (
                <Pressable
                  key={line}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  disabled={saving}
                  onPress={() => {
                    tap();
                    setPicked(on ? picked.filter((l) => l !== line) : [...picked, line]);
                  }}
                  style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: c.border, cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
                >
                  <Text style={{ flex: 1, color: c.ink, fontSize: size.lead }}>{line}</Text>
                  <SelectionDot picked={on} />
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={[column, { gap: space.sm, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.md + insets.bottom }]}>
            {error ? <Notice text={error} /> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {lines.length > 0 ? <Button title={count > 0 ? `Put ${count} in Scraps` : 'Put in Scraps'} kind="primary" busy={saving} disabled={count === 0} onPress={() => void put()} /> : null}
              {/* Its own button, not what the other one says with none picked, so neither changes what it does under a finger. */}
              <Button title={lines.length === 0 ? 'Close' : kept.current > 0 ? 'Leave the rest' : 'Keep none'} disabled={saving} onPress={close} />
            </View>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
