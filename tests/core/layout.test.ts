import { describe, expect, it } from 'vitest';
import { contentMax, deskShowsSongReadout, dockDrop, INSPECTOR_W, isRoomy, narrowTracks, sheetPlacement, songLayout, tracksChrome, WIDE_SCALE, wideScale } from '../../src/core/layout';

describe('songLayout', () => {
  it('keeps three tabs on a phone held upright', () => {
    expect(songLayout(390, 844)).toEqual({ split: false, slimBand: false, lyricsBeside: false });
    expect(songLayout(430, 932)).toEqual({ split: false, slimBand: false, lyricsBeside: false });
  });

  it('keeps three tabs, with a slim band, on a phone turned sideways, and shows Takes beside the words on the Lyrics tab when it is wide enough', () => {
    expect(songLayout(844, 390)).toEqual({ split: false, slimBand: true, lyricsBeside: true });
    expect(songLayout(667, 375)).toEqual({ split: false, slimBand: true, lyricsBeside: false });
    expect(songLayout(932, 430)).toEqual({ split: false, slimBand: true, lyricsBeside: true });
  });

  it('splits an iPad or Mac window without slimming the band', () => {
    expect(songLayout(1024, 768)).toEqual({ split: true, slimBand: false, lyricsBeside: false });
    expect(songLayout(820, 1180)).toEqual({ split: false, slimBand: false, lyricsBeside: false });
    expect(songLayout(1000, 900)).toEqual({ split: true, slimBand: false, lyricsBeside: false });
  });
});

describe('the roomy window', () => {
  it('is an iPad or a Mac window, never a phone, upright or sideways', () => {
    expect(isRoomy(1180, 820)).toBe(true);
    expect(isRoomy(1000, 630)).toBe(true);
    expect(isRoomy(820, 1180)).toBe(false);
    expect(isRoomy(932, 430)).toBe(false);
    expect(isRoomy(390, 844)).toBe(false);
  });

  it('scales text up there and leaves a phone alone', () => {
    expect(wideScale(1180, 820)).toBe(WIDE_SCALE);
    expect(wideScale(932, 430)).toBe(1);
    expect(wideScale(390, 844)).toBe(1);
  });

  it('widens a column with the text', () => {
    expect(contentMax(760, 390, 844)).toBe(760);
    expect(contentMax(760, 1180, 820)).toBe(912);
    expect(contentMax(560, 1180, 820)).toBe(672);
  });
});

describe('the Tracks tab chrome', () => {
  it('folds the band and narrows the controls on a phone, upright or sideways', () => {
    const phone = { foldedBand: true, narrowByDefault: true, oneRowToolbar: true };
    expect(tracksChrome(393, 852)).toEqual(phone);
    expect(tracksChrome(852, 393)).toEqual(phone);
  });

  it('leaves an iPad or a Mac window as it was', () => {
    const roomy = { foldedBand: false, narrowByDefault: false, oneRowToolbar: false };
    expect(tracksChrome(820, 1180)).toEqual(roomy);
    expect(tracksChrome(1180, 820)).toEqual(roomy);
  });

  it('lets the person\'s own choice win over the default', () => {
    expect(narrowTracks(null, 393, 852)).toBe(true);
    expect(narrowTracks(null, 1180, 820)).toBe(false);
    expect(narrowTracks('wide', 393, 852)).toBe(false);
    expect(narrowTracks('narrow', 1180, 820)).toBe(true);
  });
});

describe('sheetPlacement', () => {
  it('puts the panel under the timeline on an upright phone, at 45% of the pane', () => {
    expect(sheetPlacement({ width: 393, height: 852 }, { width: 393, height: 600 }, true, false)).toEqual({ edge: 'bottom', size: 270 });
  });

  it('puts it at the right, half the width, on a phone turned sideways', () => {
    expect(sheetPlacement({ width: 852, height: 393 }, { width: 800, height: 280 }, true, false)).toEqual({ edge: 'right', size: 400 });
  });

  it('puts it in the inspector at the right in a roomy window, and under the timeline with the inspector hidden', () => {
    expect(sheetPlacement({ width: 1180, height: 820 }, { width: 700, height: 700 }, true, false)).toEqual({ edge: 'right', size: INSPECTOR_W });
    expect(sheetPlacement({ width: 1180, height: 820 }, { width: 700, height: 700 }, false, false)).toEqual({ edge: 'bottom', size: 315 });
  });

  it('never puts it in an inspector on a phone, whatever the setting', () => {
    expect(sheetPlacement({ width: 393, height: 852 }, { width: 393, height: 600 }, false, false)).toEqual({ edge: 'bottom', size: 270 });
    expect(sheetPlacement({ width: 852, height: 393 }, { width: 800, height: 280 }, false, false)).toEqual({ edge: 'right', size: 400 });
  });

  it("takes all but the timeline's least height when dragged up tall, and leaves the right edge as it was", () => {
    expect(sheetPlacement({ width: 393, height: 852 }, { width: 393, height: 600 }, true, true)).toEqual({ edge: 'bottom', size: 400 });
    expect(sheetPlacement({ width: 1180, height: 820 }, { width: 700, height: 700 }, false, true)).toEqual({ edge: 'bottom', size: 500 });
    expect(sheetPlacement({ width: 852, height: 393 }, { width: 800, height: 280 }, true, true)).toEqual({ edge: 'right', size: 400 });
    expect(sheetPlacement({ width: 1180, height: 820 }, { width: 700, height: 700 }, true, true)).toEqual({ edge: 'right', size: INSPECTOR_W });
  });

  it('leaves the timeline its minimum in a short pane', () => {
    expect(sheetPlacement({ width: 393, height: 852 }, { width: 393, height: 380 }, true, false)).toEqual({ edge: 'bottom', size: 171 });
    expect(sheetPlacement({ width: 393, height: 852 }, { width: 393, height: 150 }, true, false).size).toBe(0);
  });
});

describe('deskShowsSongReadout', () => {
  it('shows the tempo, time and key while the transport, the readout and the buttons fit', () => {
    expect(deskShowsSongReadout({ room: 1000, center: 500, actions: 400, songReadout: 140, showing: true })).toBe(true);
    expect(deskShowsSongReadout({ room: 900, center: 500, actions: 400, songReadout: 140, showing: true })).toBe(true);
  });

  it('drops them when they would run into the buttons', () => {
    expect(deskShowsSongReadout({ room: 899, center: 500, actions: 400, songReadout: 140, showing: true })).toBe(false);
  });

  it('gives the same answer while they are hidden, so the toolbar does not flicker between the two', () => {
    expect(deskShowsSongReadout({ room: 899, center: 360, actions: 400, songReadout: 140, showing: false })).toBe(false);
    expect(deskShowsSongReadout({ room: 900, center: 360, actions: 400, songReadout: 140, showing: false })).toBe(true);
  });
});

describe('dockDrop', () => {
  it('toggles tall and usual on a tap', () => {
    expect(dockDrop('bottom', false, 2, -3)).toBe('tall');
    expect(dockDrop('bottom', true, 0, 0)).toBe('usual');
  });
  it('makes a usual panel tall when dragged up, and puts it away when dragged down', () => {
    expect(dockDrop('bottom', false, 0, -80)).toBe('tall');
    expect(dockDrop('bottom', false, 0, 80)).toBe('close');
  });
  it('makes a tall panel usual, not away, when dragged down', () => {
    expect(dockDrop('bottom', true, 0, 80)).toBe('usual');
    expect(dockDrop('bottom', true, 0, -80)).toBe('back');
  });
  it('returns the panel when the drag falls short', () => {
    expect(dockDrop('bottom', false, 0, 40)).toBe('back');
    expect(dockDrop('bottom', false, 0, -40)).toBe('back');
  });
  it('puts a panel at the right away only when dragged to the right', () => {
    expect(dockDrop('right', false, 80, 0)).toBe('close');
    expect(dockDrop('right', false, 30, 0)).toBe('back');
    expect(dockDrop('right', false, -80, 0)).toBe('back');
    expect(dockDrop('right', false, 0, 0)).toBe('back');
  });
});
