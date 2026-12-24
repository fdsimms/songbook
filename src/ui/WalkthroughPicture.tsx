import type { SFSymbol } from 'expo-symbols';
import React, { useEffect, useMemo } from 'react';
import { Text, View, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { parseLine } from '../core/chords';
import { SAMPLE_TITLE, SAMPLE_VERSE } from '../core/sampleSong';
import { mix } from '../core/songColor';
import { formatTime } from '../core/timeline';
import { bounceHeight, PICTURE, pictureLevels, recorded, type WalkthroughStep } from '../core/walkthrough';
import { NoTextScale } from './AppFont';
import { Icon } from './kit';
import { LATEST_RADIUS } from './LatestSongCard';
import { songTileColor } from './SongTile';
import { TrackTile } from './song/TrackTile';
import { paleBlock, radius, size, space, stroke, tabular, trackColors, useColors, useIsDark, weight, type Colors } from './theme';
import { Waveform } from './Waveform';

const BALL = 16;
/** How far the ball rises over the button, and how long one bounce takes. */
const RISE = 30;
const BOUNCE_MS = 950;
/** How long a recording takes to fill its block and start over. */
const RECORDING_MS = 4200;

/** From 0 to 1 over and over. Still at `rest` with Reduce Motion on. */
function useLoop(ms: number, rest: number) {
  const still = useReducedMotion();
  const at = useSharedValue(rest);
  useEffect(() => {
    if (still) return;
    at.value = 0;
    at.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1);
  }, [still, ms]);
  return at;
}

/** The ball, landing on `y` over and over: the button this step means. */
function Ball({ x, y }: { x: number; y: number }) {
  const c = useColors();
  const at = useLoop(BOUNCE_MS, 0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -RISE * bounceHeight(at.value) }] }));
  return <Animated.View style={[{ position: 'absolute', left: x - BALL / 2, top: y - BALL - space.xxs, width: BALL, height: BALL, borderRadius: BALL / 2, backgroundColor: c.ink }, style]} />;
}

/** What it holds, uncovered from the left as if it were being recorded. */
function Growing({ width, children }: { width: number; children: React.ReactNode }) {
  const at = useLoop(RECORDING_MS, 1);
  const style = useAnimatedStyle(() => ({ width: width * recorded(at.value) }));
  return <Animated.View style={[{ overflow: 'hidden' }, style]}>{children}</Animated.View>;
}

function Wave({ kind, width, height, color }: { kind: number; width: number; height: number; color: string }) {
  const count = Math.floor(width / 5);
  const levels = useMemo(() => pictureLevels(kind, count), [kind, count]);
  return <Waveform peaks={levels} bucket={1} offset={0} length={count} width={width} height={height} color={color} />;
}

/** Text at its own size, whatever the text size in Settings or on the phone: the picture is laid out to fit it. */
function Words({ children, style }: { children: React.ReactNode; style: TextStyle }) {
  return (
    <Text allowFontScaling={false} numberOfLines={1} style={style}>
      {children}
    </Text>
  );
}

/** Something at a place in the picture. */
function At({ x, y, w, h, style, children }: { x: number; y: number; w?: number; h?: number; style?: ViewStyle; children?: React.ReactNode }) {
  return <View style={[{ position: 'absolute', left: x, top: y, width: w, height: h }, style]}>{children}</View>;
}

/** A button as the app draws it. Only a picture of one: nothing here can be pressed. */
function Key({ x, y, w, h, corner = radius.pill, title, icon, fallback, back, ink, dot }: { x: number; y: number; w: number; h: number; corner?: number; title?: string; icon?: SFSymbol; fallback?: string; back: string; ink: string; dot?: string }) {
  return (
    <At x={x} y={y} w={w} h={h} style={{ borderRadius: corner, backgroundColor: back, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm }}>
      {dot ? <View style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: dot }} /> : null}
      {icon ? <Icon name={icon} color={ink} size={18} fallback={fallback} /> : null}
      {title ? <Words style={{ color: ink, fontSize: size.body, fontWeight: weight.semibold }}>{title}</Words> : null}
    </At>
  );
}

const EDGE = 26;
const ACROSS = PICTURE.width - 2 * EDGE;
const MIDDLE = PICTURE.width / 2;

type Drawn = { c: Colors; color: string; isDark: boolean; step: WalkthroughStep };

function IdeaPicture({ c, color, step }: Drawn) {
  return (
    <>
      <At x={EDGE} y={40} w={ACROSS} h={112} style={{ borderRadius: radius.lg, backgroundColor: color, paddingHorizontal: space.lg, paddingVertical: space.md, justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c.onTrack }} />
          <Words style={{ flex: 1, color: c.onTrack, fontSize: size.callout, fontWeight: weight.bold }}>Recording</Words>
          <Words style={{ color: c.onTrack, fontSize: size.callout, fontWeight: weight.bold, ...tabular }}>{formatTime(7)}</Words>
        </View>
        <Growing width={ACROSS - 2 * space.lg}>
          <Wave kind={1} width={ACROSS - 2 * space.lg} height={50} color={c.onTrack} />
        </Growing>
      </At>
      <Key x={EDGE} y={220} w={ACROSS} h={52} corner={radius.lg} title={step.button} dot={c.record} back={c.ink} ink={c.bg} />
      <Ball x={MIDDLE} y={220} />
    </>
  );
}

function SongPicture({ c, color, step }: Drawn) {
  const plus = 44;
  const left = PICTURE.width - EDGE - plus;
  return (
    <>
      <Key x={left} y={24} w={plus} h={plus} icon="plus" fallback="+" back={c.fill} ink={c.ink} />
      <At x={EDGE} y={24} w={left - EDGE - space.smd} h={plus} style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
        <Words style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{step.button}</Words>
      </At>
      <At x={40} y={94} w={190} h={58} style={{ borderRadius: radius.lg, backgroundColor: mix(color, c.bg, 0.45), paddingHorizontal: space.md, paddingVertical: space.smd, transform: [{ rotate: '-4deg' }] }}>
        <Words style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>Melody idea</Words>
      </At>
      <At x={EDGE} y={136} w={ACROSS} h={136} style={{ borderRadius: LATEST_RADIUS, backgroundColor: color, paddingHorizontal: space.lg, paddingVertical: space.lg, gap: space.xxs }}>
        <Words style={{ color: c.onTrack, fontSize: size.clock, fontWeight: weight.bold }}>{SAMPLE_TITLE}</Words>
        <Words style={{ color: c.onTrack, fontSize: size.small }}>{verse(1).map((s) => s.text).join('')}</Words>
        <View style={{ flex: 1 }} />
        <Wave kind={2} width={ACROSS - 2 * space.lg} height={38} color={c.onTrack} />
      </At>
      <Ball x={left + plus / 2} y={24} />
    </>
  );
}

/** A line of the sample song's verse, as the pieces its chords cut it into. */
function verse(line: number): { chord: string | null; text: string }[] {
  const parsed = parseLine(SAMPLE_VERSE[line], true);
  return parsed.kind === 'lyric' ? parsed.segments : [];
}

function LyricsPicture({ c, color, step }: Drawn) {
  const tabs = [step.button, 'Takes', 'Tracks'];
  const tab = (ACROSS - 2 * space.xs) / tabs.length;
  return (
    <>
      <At x={EDGE} y={56} w={ACROSS} h={44} style={{ borderRadius: radius.pill, backgroundColor: c.fill, padding: space.xs, flexDirection: 'row' }}>
        {tabs.map((t, i) => (
          <View key={t} style={{ flex: 1, borderRadius: radius.pill, backgroundColor: i === 0 ? color : undefined, alignItems: 'center', justifyContent: 'center' }}>
            <Words style={{ color: i === 0 ? c.onTrack : c.inkSoft, fontSize: size.small, fontWeight: weight.semibold }}>{t}</Words>
          </View>
        ))}
      </At>
      <Ball x={EDGE + space.xs + tab / 2} y={56} />
      {[1, 2].map((line) => (
        <At key={line} x={EDGE} y={126 + (line - 1) * 76} style={{ flexDirection: 'row' }}>
          {verse(line).map((s, i) => (
            <View key={i} style={{ alignItems: 'flex-start', gap: space.xxs }}>
              <View style={{ height: 26, borderRadius: radius.sm, paddingHorizontal: space.sm, justifyContent: 'center', backgroundColor: s.chord ? color : undefined }}>
                <Words style={{ color: c.onTrack, fontSize: size.callout, fontWeight: weight.bold }}>{s.chord ?? ''}</Words>
              </View>
              <Text allowFontScaling={false} style={{ color: c.ink, fontSize: size.heading, lineHeight: 28, fontWeight: weight.semibold }}>
                {s.text}
              </Text>
            </View>
          ))}
        </At>
      ))}
    </>
  );
}

function TakePicture({ c, color, isDark, step }: Drawn) {
  const takes = [
    { name: 'Take 3', length: 31, best: true },
    { name: 'Take 2', length: 28, best: false },
    { name: 'Take 1', length: 27, best: false },
  ];
  const pale = mix(color, c.bg, isDark ? 0.42 : 0.5);
  return (
    <>
      {takes.map((t, i) => (
        <At key={t.name} x={EDGE} y={22 + i * 52} w={ACROSS} h={46} style={{ borderRadius: radius.md, backgroundColor: t.best ? color : pale, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md }}>
          <Words style={{ color: t.best ? c.onTrack : c.ink, fontSize: size.callout, fontWeight: weight.bold }}>{t.name}</Words>
          <View style={{ flex: 1 }}>
            <Wave kind={3 + i} width={118} height={28} color={t.best ? c.onTrack : c.ink} />
          </View>
          <Words style={{ color: t.best ? c.onTrack : c.ink, fontSize: size.callout, fontWeight: weight.semibold, ...tabular }}>{formatTime(t.length)}</Words>
          <View style={{ width: 18 }}>{t.best ? <Icon name="star.fill" color={c.onTrack} size={18} fallback="★" /> : null}</View>
        </At>
      ))}
      <Key x={EDGE} y={226} w={ACROSS} h={50} title={step.button} icon="circle.fill" fallback="●" back={c.record} ink={c.onRecord} />
      <Ball x={MIDDLE} y={226} />
    </>
  );
}

function LayerPicture({ c, step }: Drawn) {
  // Named so each tile shows what it is (src/core/trackKind.ts). The third is the one being recorded.
  const tracks = [
    { name: 'Guitar', color: trackColors.block[0], from: 0, width: 240 },
    { name: 'Vocal', color: trackColors.block[1], from: 44, width: 196 },
    { name: 'Harmony', color: trackColors.block[3], from: 118, width: 122 },
  ];
  const lane = EDGE + 44 + space.xsm;
  return (
    <>
      {tracks.map((t, i) => {
        const last = i === tracks.length - 1;
        const clip = (
          <View style={{ width: t.width, height: 44, borderRadius: radius.md, backgroundColor: t.color, padding: space.sm, justifyContent: 'center' }}>
            <Wave kind={6 + i} width={t.width - 2 * space.sm} height={30} color={c.onTrack} />
          </View>
        );
        return (
          <React.Fragment key={t.name}>
            {last ? <At x={EDGE - 3} y={22 + i * 52 - 3} w={50} h={50} style={{ borderRadius: radius.lg, borderWidth: stroke.ring, borderColor: c.record }} /> : null}
            <At x={EDGE} y={22 + i * 52}>
              <TrackTile track={{ name: t.name }} color={t.color} side={44} />
            </At>
            <At x={lane + t.from} y={22 + i * 52}>
              {last ? <Growing width={t.width}>{clip}</Growing> : clip}
            </At>
          </React.Fragment>
        );
      })}
      <Key x={EDGE} y={224} w={210} h={48} title={step.button} icon="plus" fallback="+" back={c.fill} ink={c.ink} />
      <Ball x={EDGE + 105} y={224} />
    </>
  );
}

function SharePicture({ c, color, step }: Drawn) {
  const button = 122;
  const right = PICTURE.width - EDGE - button;
  return (
    <>
      {[0, 1, 3].map((n, i) => (
        <At key={n} x={EDGE} y={28 + i * 48} w={120} h={42} style={{ borderRadius: radius.md, backgroundColor: trackColors.block[n], paddingHorizontal: space.sm, justifyContent: 'center' }}>
          <Wave kind={6 + i} width={120 - 2 * space.sm} height={28} color={c.onTrack} />
        </At>
      ))}
      <At x={EDGE + 120} y={28} w={right - EDGE - 120} h={138} style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="chevron.right" color={c.ink} size={22} fallback="›" />
      </At>
      <At x={right} y={28} w={button} h={138} style={{ borderRadius: radius.lg, backgroundColor: color, padding: space.md, justifyContent: 'space-between' }}>
        <Words style={{ color: c.onTrack, fontSize: size.lead, fontWeight: weight.bold }}>{SAMPLE_TITLE}</Words>
        <Wave kind={9} width={button - 2 * space.md} height={44} color={c.onTrack} />
        <Words style={{ color: c.onTrack, fontSize: size.caption, fontWeight: weight.semibold, ...tabular }}>{formatTime(168)}</Words>
      </At>
      <Key x={right} y={224} w={button} h={48} title={step.button} icon="square.and.arrow.up" fallback="↑" back={c.fill} ink={c.ink} />
      <Ball x={right + button / 2} y={224} />
    </>
  );
}

const PICTURES: Record<WalkthroughStep['id'], (drawn: Drawn) => React.ReactNode> = {
  idea: IdeaPicture,
  song: SongPicture,
  lyrics: LyricsPicture,
  take: TakePicture,
  layer: LayerPicture,
  share: SharePicture,
};

/**
 * The picture for a step of How Tinpan works (src/core/walkthrough.ts), made of the app's own pieces (a recording, a
 * song's block, takes, tracks) with the ball bouncing on the button the step means. The words beside it say the same, so
 * VoiceOver skips it, and nothing in it can be pressed. With Reduce Motion on, the ball rests on the button and the
 * recordings are drawn whole. Drawn at one size and scaled (`pictureFit`), so it never has to wrap.
 */
export function WalkthroughPicture({ step, scale }: { step: WalkthroughStep; scale: number }) {
  const c = useColors();
  const isDark = useIsDark();
  const color = songTileColor(step.color);
  const Picture = PICTURES[step.id];
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: PICTURE.height * scale, borderRadius: LATEST_RADIUS, backgroundColor: paleBlock(color, c, isDark), overflow: 'hidden', alignItems: 'center' }}
    >
      <NoTextScale>
        <View style={{ width: PICTURE.width, height: PICTURE.height, transform: [{ translateY: (-PICTURE.height * (1 - scale)) / 2 }, { scale }] }}>
          <Picture c={c} color={color} isDark={isDark} step={step} />
        </View>
      </NoTextScale>
    </View>
  );
}
