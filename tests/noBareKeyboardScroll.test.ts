/// <reference types="node" />
/**
 * A scroll view that makes room for the keyboard, or is held still while something is dragged, is a
 * `SettledScrollView` (src/ui/SettledScrollView.tsx, which says why). In React Native's own, a flick cut short
 * by either leaves every button in it dead until the screen is opened again. A list takes it with
 * `renderScrollComponent={(props) => <SettledScrollView {...props} />}`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const SCANNED = ['src/ui', 'src/app'].map((d) => join(ROOT, d));

/** The bare ones that stay, each with its reason. */
const EXEMPT: Record<string, string> = {
  'src/ui/song/ScrollHold.tsx':
    "HeldAnimatedScrollView's onScroll is an Animated.event the native driver runs. SettledScrollView hands its scroll view a new ref on every render, which would take that event off and put it back each time.",
};

/** The opening tags of React Native's own scroll views and lists in a source file, props and all. */
function scrollTags(source: string): { line: number; tag: string }[] {
  return [...source.matchAll(/<(?:Animated\.)?(?:ScrollView|FlatList|SectionList)(?=[\s/>])/g)].map((m) => {
    let depth = 0;
    let end = m.index;
    for (; end < source.length; end++) {
      if (source[end] === '{') depth++;
      else if (source[end] === '}') depth--;
      else if (source[end] === '>' && depth === 0) break;
    }
    return { line: source.slice(0, m.index).split('\n').length, tag: source.slice(m.index, end + 1) };
  });
}

/** Whether a flick in it can be cut short: it makes room for the keyboard, or its scrolling is switched on and off. */
const cutShort = (tag: string) => /\sautomaticallyAdjustKeyboardInsets(?!=\{false\})/.test(tag) || /\sscrollEnabled=\{(?!(?:true|false)\})/.test(tag);
const isBare = (tag: string) => cutShort(tag) && !/\srenderScrollComponent=\{[^}]*<SettledScrollView\b/.test(tag);

const bareIn = (source: string) => scrollTags(source).filter(({ tag }) => isBare(tag));

describe('scroll views whose flick can be cut short', () => {
  const files = SCANNED.flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => join(dir, f)),
  );
  const bare = files.flatMap((f) => bareIn(readFileSync(f, 'utf8')).map(({ line }) => ({ file: relative(ROOT, f), line })));

  it('scans the screens', () => {
    expect(files.some((f) => f.endsWith('SoundScroll.tsx'))).toBe(true);
    expect(files.some((f) => f.endsWith('Songs.tsx'))).toBe(true);
  });

  it('matches what it is meant to catch', () => {
    expect(bareIn('<ScrollView\n  onLayout={(e) => place(e)}\n  automaticallyAdjustKeyboardInsets\n>')).toHaveLength(1);
    expect(bareIn('<ScrollView horizontal scrollEnabled={!held}>')).toHaveLength(1);
    expect(bareIn('<Animated.ScrollView {...props} scrollEnabled={!held} />')).toHaveLength(1);
    expect(bareIn('<FlatList data={rows} scrollEnabled={!painting} />')).toHaveLength(1);
    expect(bareIn('<FlatList data={rows} scrollEnabled={!painting} renderScrollComponent={(props) => <SettledScrollView {...props} />} />')).toEqual([]);
    expect(bareIn('<SettledScrollView automaticallyAdjustKeyboardInsets scrollEnabled={!held}>')).toEqual([]);
    expect(bareIn('<ScrollView horizontal scrollEnabled={false}><Field automaticallyAdjustKeyboardInsets /></ScrollView>')).toEqual([]);
  });

  it('finds none outside SettledScrollView', () => {
    expect(bare.filter(({ file }) => !(file in EXEMPT)).map(({ file, line }) => `${file}:${line}`)).toEqual([]);
  });

  it.each(Object.keys(EXEMPT))('still needs %s on the list', (file) => {
    expect(bare.filter((b) => b.file === file)).toHaveLength(1);
  });
});
