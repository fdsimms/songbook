import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STILL_AFTER_MS, untilStill } from '../../src/core/coasting';

describe('when a flicked scroll view has stopped', () => {
  it('waits while it is still moving', () => {
    expect(untilStill(1000, 1000)).toBe(STILL_AFTER_MS);
    expect(untilStill(1000, 1016)).toBe(STILL_AFTER_MS - 16);
  });

  it('has stopped once nothing has moved for a moment', () => {
    expect(untilStill(1000, 1000 + STILL_AFTER_MS)).toBe(0);
    expect(untilStill(1000, 9000)).toBe(0);
  });

  it('never waits longer than that moment, even if the clock says it moved later than now', () => {
    expect(untilStill(1010, 1000)).toBe(STILL_AFTER_MS);
  });
});

/**
 * `SettledScrollView` ends a flick by writing a field of React Native's own scroll view. An update that renames the
 * field would leave the buttons dead again with nothing to show for it, so this reads React Native's source.
 */
describe('the scroll view React Native ships', () => {
  const source = readFileSync(join(__dirname, '../../node_modules/react-native/Libraries/Components/ScrollView/ScrollView.js'), 'utf8');

  it('takes every touch while a flick has started and not ended', () => {
    expect(source).toMatch(/_isAnimating[^]{0,400}this\._lastMomentumScrollEndTime < this\._lastMomentumScrollBeginTime/);
    expect(source).toMatch(/_handleStartShouldSetResponderCapture[^]{0,400}if \(this\._isAnimating\(\)\) \{\s*return true;/);
  });

  it('times a flick with the same clock and hands itself out', () => {
    expect(source).toMatch(/this\._lastMomentumScrollEndTime = global\.performance\.now\(\)/);
    expect(source).toMatch(/getScrollResponder[^]{0,200}return this as any/);
  });
});
