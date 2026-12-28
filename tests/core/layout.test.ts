import { drawerWithEffects } from '../../src/core/layout';
import { describe, expect, it } from 'vitest';
import { clampDock, EDITOR_TALLEST, contentMax, deskMiddle, deskShowsSongReadout, dockDrag, dockDrop, deskDrag, deskPanes, fitDigits, INSPECTOR_RANGE, isRoomy, LYRICS_RANGE, drawerPane, parseDeskWidths, TAKES_MIN_W, draggedColumn, isColumnDrag, PANEL_MIN, PANEL_MIN_W, panelShare, panelSizeKey, parsePanelSize, sheetPlacement, songLayout, TIMELINE_MIN_W, tightTransport, trackColumn, trackColumns, trackWidthOf, tracksChrome, WIDE_SCALE, wideScale, type DeskWidths, type PanelSize, editorLeaves, listOpensAt, scrollToShow } from '../../src/core/layout';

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
});

describe('sheetPlacement', () => {
  const usual = { bottom: null, right: null, editor: null };
  const place = (window: { width: number; height: number }, pane: { width: number; height: number }, inspector: boolean, chosen: PanelSize = usual) => {
    const { edge, size } = sheetPlacement(window, pane, inspector, chosen, INSPECTOR_RANGE.usual, null);
    return { edge, size };
  };

  it('puts the panel under the timeline on an upright phone, at 45% of the pane', () => {
    expect(place({ width: 393, height: 852 }, { width: 393, height: 600 }, true)).toEqual({ edge: 'bottom', size: 270 });
  });

  it('puts it at the right, half the width, on a phone turned sideways', () => {
    expect(place({ width: 852, height: 393 }, { width: 800, height: 280 }, true)).toEqual({ edge: 'right', size: 400 });
  });

  it('puts it in the inspector at the right in a roomy window, and under the timeline with the inspector hidden', () => {
    expect(place({ width: 1180, height: 820 }, { width: 700, height: 700 }, true)).toEqual({ edge: 'right', size: INSPECTOR_RANGE.usual });
    expect(place({ width: 1180, height: 820 }, { width: 700, height: 700 }, false)).toEqual({ edge: 'bottom', size: 315 });
  });

  it('never puts it in an inspector on a phone, whatever the setting', () => {
    expect(place({ width: 393, height: 852 }, { width: 393, height: 600 }, false)).toEqual({ edge: 'bottom', size: 270 });
    expect(place({ width: 852, height: 393 }, { width: 800, height: 280 }, false)).toEqual({ edge: 'right', size: 400 });
  });

  it('keeps the size the handle left it at, as a share of the pane', () => {
    expect(place({ width: 393, height: 852 }, { width: 393, height: 600 }, true, { bottom: 0.6, right: null, editor: null })).toEqual({ edge: 'bottom', size: 360 });
    expect(place({ width: 393, height: 852 }, { width: 393, height: 500 }, true, { bottom: 0.6, right: null, editor: null })).toEqual({ edge: 'bottom', size: 300 });
    expect(place({ width: 852, height: 393 }, { width: 800, height: 280 }, true, { bottom: 0.6, right: 0.4, editor: null })).toEqual({ edge: 'right', size: 320 });
  });

  it("keeps a kept size between the panel's least and the top of the pane", () => {
    expect(place({ width: 393, height: 852 }, { width: 393, height: 600 }, true, { bottom: 1, right: null, editor: null })).toEqual({ edge: 'bottom', size: 600 });
    expect(place({ width: 393, height: 852 }, { width: 393, height: 600 }, true, { bottom: 0.05, right: null, editor: null })).toEqual({ edge: 'bottom', size: PANEL_MIN });
    expect(place({ width: 852, height: 393 }, { width: 800, height: 280 }, true, { bottom: null, right: 1, editor: null })).toEqual({ edge: 'right', size: 800 });
    expect(place({ width: 852, height: 393 }, { width: 800, height: 280 }, true, { bottom: null, right: 0.1, editor: null })).toEqual({ edge: 'right', size: PANEL_MIN_W });
  });

  it('leaves the inspector its width whatever the handle was left at', () => {
    expect(place({ width: 1180, height: 820 }, { width: 700, height: 700 }, true, { bottom: 0.9, right: 0.9, editor: null })).toEqual({ edge: 'right', size: INSPECTOR_RANGE.usual });
  });

  it('gives a short pane a panel of at least PANEL_MIN, or the whole pane when it is shorter', () => {
    expect(place({ width: 393, height: 852 }, { width: 393, height: 380 }, true)).toEqual({ edge: 'bottom', size: 171 });
    expect(sheetPlacement({ width: 393, height: 852 }, { width: 393, height: 150 }, true, usual, INSPECTOR_RANGE.usual, null).size).toBe(150);
  });

  it('lets the handle take a panel at the right all the way across, and opens it leaving the timeline a strip', () => {
    const { range } = sheetPlacement({ width: 852, height: 393 }, { width: 460, height: 280 }, true, usual, INSPECTOR_RANGE.usual, null);
    expect(range).toEqual({ least: PANEL_MIN_W, usual: PANEL_MIN_W, most: 460 });
    expect(sheetPlacement({ width: 852, height: 393 }, { width: 800, height: 280 }, true, usual, INSPECTOR_RANGE.usual, null).range.usual).toBe(800 - Math.max(TIMELINE_MIN_W, 400));
  });

  it('gives the handle its range', () => {
    expect(sheetPlacement({ width: 393, height: 852 }, { width: 393, height: 600 }, true, usual, INSPECTOR_RANGE.usual, null).range).toEqual({ least: PANEL_MIN, usual: 270, most: 600 });
    expect(sheetPlacement({ width: 393, height: 852 }, { width: 393, height: 300 }, true, usual, INSPECTOR_RANGE.usual, null).range).toEqual({ least: PANEL_MIN, usual: PANEL_MIN, most: 300 });
  });
});

describe('the panel of an editor', () => {
  const phone = { width: 393, height: 852 };
  const pane = { width: 393, height: 600 };
  const editor = (chosen: PanelSize = usual, wantsWidth = false, window = phone, inside = pane) => sheetPlacement(window, inside, true, chosen, INSPECTOR_RANGE.usual, 84, wantsWidth);
  const usual = { bottom: null, right: null, editor: null };

  it("opens under the timeline leaving it the track's lane", () => {
    expect(editor()).toMatchObject({ edge: 'bottom', size: 516, range: { usual: 516, most: 600 } });
  });

  it('keeps its own height, and leaves the others theirs', () => {
    expect(editor({ bottom: 0.3, right: null, editor: 0.6 }).size).toBe(360);
    expect(editor({ bottom: 0.3, right: null, editor: null }).size).toBe(516);
    expect(panelSizeKey('bottom', true)).toBe('editor');
    expect(panelSizeKey('bottom', false)).toBe('bottom');
    expect(panelSizeKey('right', true)).toBe('right');
  });

  it("grows no taller than an editor needs on an iPad held upright", () => {
    expect(editor(usual, false, { width: 820, height: 1180 }, { width: 820, height: 960 }).size).toBe(EDITOR_TALLEST);
  });

  it('is never shorter than another panel in a short pane', () => {
    expect(editor(usual, false, phone, { width: 393, height: 140 }).size).toBe(140);
    expect(sheetPlacement(phone, { width: 393, height: 600 }, true, usual, INSPECTOR_RANGE.usual, 500).size).toBe(270);
  });

  it('goes beside the timeline on a phone turned sideways, unless it needs the width', () => {
    const sideways = { width: 852, height: 393 };
    const room = { width: 852, height: 280 };
    expect(editor(usual, false, sideways, room)).toMatchObject({ edge: 'right', size: 426 });
    expect(editor(usual, true, sideways, room)).toMatchObject({ edge: 'bottom', size: 196 });
  });
});

describe('panelShare and parsePanelSize', () => {
  it('keeps a size as a share of the pane across the edge it is on', () => {
    expect(panelShare(300, { width: 393, height: 600 }, 'bottom')).toBe(0.5);
    expect(panelShare(200, { width: 800, height: 280 }, 'right')).toBe(0.25);
    expect(panelShare(200, { width: 0, height: 0 }, 'bottom')).toBeNull();
  });

  it('starts at the usual size, and keeps a panel that was dragged up tall as tall as it goes', () => {
    expect(parsePanelSize({})).toEqual({ bottom: null, right: null, editor: null });
    expect(parsePanelSize({ tallPanel: true })).toEqual({ bottom: 1, right: null, editor: null });
    expect(parsePanelSize({ tallPanel: false })).toEqual({ bottom: null, right: null, editor: null });
  });

  it('reads a saved size and drops one that is not a share', () => {
    expect(parsePanelSize({ panelSize: { bottom: 0.6, right: 0.4 } })).toEqual({ bottom: 0.6, right: 0.4, editor: null });
    expect(parsePanelSize({ panelSize: { editor: 0.8 } })).toEqual({ bottom: null, right: null, editor: 0.8 });
    expect(parsePanelSize({ panelSize: { bottom: 'big', right: 3 }, tallPanel: true })).toEqual({ bottom: null, right: null, editor: null });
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
  const range = { least: 160, usual: 270, most: 400 };
  it('keeps the panel where the handle lets go', () => {
    expect(dockDrop('bottom', 270, 0, -50, range)).toEqual({ kind: 'size', size: 320 });
    expect(dockDrop('bottom', 270, 0, 40, range)).toEqual({ kind: 'size', size: 230 });
    expect(dockDrop('right', 400, -50, 0, range)).toEqual({ kind: 'size', size: 400 });
    expect(dockDrop('right', 300, 30, 0, range)).toEqual({ kind: 'size', size: 270 });
  });
  it('stops at its least and most', () => {
    expect(dockDrop('bottom', 270, 0, -300, range)).toEqual({ kind: 'size', size: 400 });
    expect(dockDrop('bottom', 270, 0, 150, range)).toEqual({ kind: 'size', size: 160 });
  });
  it('puts it away only when let go well past its least', () => {
    expect(dockDrop('bottom', 270, 0, 171, range)).toEqual({ kind: 'close' });
    expect(dockDrop('bottom', 270, 0, 170, range)).toEqual({ kind: 'size', size: 160 });
    expect(dockDrop('right', 270, 171, 0, range)).toEqual({ kind: 'close' });
  });
  it('makes a panel at the bottom as tall as it goes on a tap, and back when it already is', () => {
    expect(dockDrop('bottom', 270, 2, -3, range)).toEqual({ kind: 'size', size: 400 });
    expect(dockDrop('bottom', 400, 0, 0, range)).toEqual({ kind: 'size', size: 270 });
    expect(dockDrop('right', 300, 0, 0, range)).toEqual({ kind: 'size', size: 300 });
  });
});

describe('dockDrag', () => {
  const range = { least: 160, usual: 270, most: 400 };
  it('follows the finger up to its most, and below its least toward away', () => {
    expect(dockDrag('bottom', 270, 0, -50, range)).toBe(320);
    expect(dockDrag('bottom', 270, 0, -500, range)).toBe(400);
    expect(dockDrag('bottom', 270, 0, 200, range)).toBe(70);
    expect(dockDrag('bottom', 270, 0, 500, range)).toBe(0);
    expect(dockDrag('right', 300, 40, 0, range)).toBe(260);
  });
});

describe('clampDock', () => {
  it('keeps a size between least and most, in whole points', () => {
    expect(clampDock(300.4, { least: 160, usual: 270, most: 400 })).toBe(300);
    expect(clampDock(80, { least: 160, usual: 270, most: 400 })).toBe(160);
    expect(clampDock(480, { least: 160, usual: 270, most: 400 })).toBe(400);
  });
});

describe('deskPanes', () => {
  const both = { lyrics: true, inspector: true };
  const usual = { lyrics: null, inspector: null };
  it('opens at the usual widths, and keeps the widths a divider left', () => {
    expect(deskPanes(1400, both, usual)).toEqual({
      lyrics: { size: 340, range: { least: 240, usual: 340, most: 520 } },
      inspector: { size: 380, range: { least: 280, usual: 380, most: 560 } },
    });
    expect(deskPanes(1400, both, { lyrics: 450, inspector: 300 }).lyrics.size).toBe(450);
    expect(deskPanes(1400, both, { lyrics: 450, inspector: 300 }).inspector.size).toBe(300);
  });
  it('keeps a saved width between the least and most', () => {
    expect(deskPanes(1800, both, { lyrics: 50, inspector: 5000 })).toMatchObject({ lyrics: { size: LYRICS_RANGE.least }, inspector: { size: INSPECTOR_RANGE.most } });
  });
  it('gives the inspector up first when the window is narrow, down to its least, then the sidebar', () => {
    const p = deskPanes(900, both, { lyrics: 400, inspector: 400 });
    expect(p.inspector.size).toBe(INSPECTOR_RANGE.least);
    expect(p.lyrics.size).toBe(300);
    expect(deskPanes(860, both, { lyrics: 520, inspector: 560 })).toMatchObject({ lyrics: { size: 260 }, inspector: { size: 280 } });
  });
  it('leaves the middle more room in a small window, from the widths nobody chose', () => {
    const at = (w: number, chosen: DeskWidths) => {
      const p = deskPanes(w, both, chosen);
      return [p.lyrics.size, p.inspector.size];
    };
    expect(at(1024, usual)).toEqual([304, 280]);
    expect(at(1100, usual)).toEqual([340, 320]);
    expect(at(1180, usual)).toEqual([340, 380]);
    // A chosen width stays, as long as the middle has its least.
    expect(at(1024, { lyrics: 340, inspector: 364 })).toEqual([340, 364]);
    expect(at(1024, { lyrics: null, inspector: 380 })).toEqual([304, 380]);
  });
  it('says how wide the middle is', () => {
    expect(deskMiddle(1024, both, usual)).toBe(440);
    expect(deskMiddle(1024, { lyrics: false, inspector: true }, usual)).toBe(644);
    expect(deskMiddle(1024, { lyrics: false, inspector: false }, usual)).toBe(1024);
  });
  it('lets a drag go as far as leaves the middle its room', () => {
    expect(deskPanes(1200, both, usual).lyrics.range.most).toBe(1200 - TAKES_MIN_W - 380);
    expect(deskPanes(1000, { lyrics: true, inspector: false }, usual).lyrics.range.most).toBe(520);
  });
  it('takes no room for a hidden pane', () => {
    expect(deskPanes(900, { lyrics: true, inspector: false }, { lyrics: 520, inspector: null }).lyrics.size).toBe(520);
  });
});

describe('deskDrag', () => {
  const range = { least: 240, usual: 340, most: 520 };
  it('widens the sidebar to the right and the inspector to the left', () => {
    expect(deskDrag('lyrics', 340, 60, range)).toBe(400);
    expect(deskDrag('inspector', 340, 60, range)).toBe(280);
  });
  it('stops at the range', () => {
    expect(deskDrag('lyrics', 340, 900, range)).toBe(520);
    expect(deskDrag('lyrics', 340, -900, range)).toBe(240);
  });
});

describe('drawerPane', () => {
  const none = { mixer: null, panel: null };
  it('opens the mixer taller than the rest, and neither past its share of the window', () => {
    expect(drawerPane(900, 'mixer', none).size).toBe(468);
    expect(drawerPane(900, 'effects', none).size).toBe(344);
    expect(drawerPane(900, 'part', none).size).toBe(344);
    expect(drawerPane(700, 'mixer', none).size).toBe(400);
    expect(drawerPane(640, 'effects', none).size).toBe(320);
  });

  it('stays where it was dragged, each on its own, and leaves the timeline some rows', () => {
    expect(drawerPane(900, 'mixer', { mixer: 520, panel: null }).size).toBe(520);
    expect(drawerPane(900, 'effects', { mixer: 520, panel: null }).size).toBe(344);
    expect(drawerPane(900, 'mixer', { mixer: 5000, panel: null }).size).toBe(600);
    expect(drawerPane(900, 'effects', { mixer: null, panel: 10 }).size).toBe(180);
    expect(drawerPane(400, 'effects', none)).toEqual({ size: 180, range: { least: 180, usual: 180, most: 180 } });
  });
});

describe('parseDeskWidths', () => {
  it('reads saved widths and drops anything else', () => {
    expect(parseDeskWidths({})).toEqual({ lyrics: null, inspector: null });
    expect(parseDeskWidths({ deskWidths: { lyrics: 400.4, inspector: 'wide' } })).toEqual({ lyrics: 400, inspector: null });
    expect(parseDeskWidths({ deskWidths: { lyrics: -3, inspector: NaN } })).toEqual({ lyrics: null, inspector: null });
  });
});

describe('tightTransport', () => {
  it('is only for a window narrower than any iPhone at its usual zoom', () => {
    expect([320, 375, 390, 1024].map(tightTransport)).toEqual([true, false, false, false]);
  });
});

describe('fitDigits', () => {
  it('keeps the size asked for when the time fits, and before the room is known', () => {
    expect(fitDigits(100, '0:12.3'.length, 22)).toBe(22);
    expect(fitDigits(0, 6, 33)).toBe(33);
  });

  it('shrinks a time that would be cut short, and never to nothing', () => {
    const fitted = fitDigits(98, 6, 33);
    expect(fitted).toBeLessThan(33);
    expect(fitted * 6 * 0.62).toBeLessThanOrEqual(98);
    expect(fitDigits(12, 6, 33)).toBe(10);
  });
});

describe('trackColumn', () => {
  /** What shows for a choice in a window, where Tracks has the whole width unless told otherwise. */
  const shown = (choice: Parameters<typeof trackColumn>[0], [w, h]: readonly [number, number], { compact = false, tracks = w } = {}) => trackColumn(choice, compact, w, h, tracks);
  const upright = [393, 852] as const;
  const sideways = [852, 393] as const;
  const mac = [1440, 900] as const;

  it('starts as small as it goes on a phone, with every control in a roomy window', () => {
    expect(shown(null, upright)).toBe('tiles');
    expect(shown(null, sideways)).toBe('narrow');
    expect(shown(null, mac, { tracks: 720 })).toBe('wide');
  });
  it('starts narrow in a roomy window that leaves Tracks little room', () => {
    expect(shown(null, [1024, 768], { tracks: 440 })).toBe('narrow');
    expect(shown('wide', [1024, 768], { tracks: 440 })).toBe('wide');
  });
  it('shows only tiles on a phone held upright, where the picked track has a row of its own', () => {
    expect(shown('narrow', upright)).toBe('tiles');
    expect(shown('narrow', sideways)).toBe('narrow');
    expect(shown('narrow', [820, 1180])).toBe('narrow');
    expect(shown('narrow', mac)).toBe('narrow');
  });
  it('shows the names, or every control, where that was chosen, on a phone held upright too', () => {
    expect(shown('names', upright)).toBe('narrow');
    expect(shown('names', mac)).toBe('narrow');
    expect(shown('wide', upright)).toBe('wide');
  });
  it('shows the names in the shortest rows, which have no room for every control', () => {
    expect(shown('wide', upright, { compact: true })).toBe('narrow');
    expect(shown('wide', mac, { compact: true })).toBe('narrow');
    expect(shown(null, mac, { compact: true })).toBe('narrow');
    expect(shown('narrow', upright, { compact: true })).toBe('tiles');
  });
});

describe('dragging the track controls', () => {
  const widths = { tiles: 76, narrow: 104, wide: 190 };

  it('remembers each column of a window as the choice that shows it there again', () => {
    for (const [w, h] of [[393, 852], [852, 393], [820, 1180], [1440, 900]]) {
      for (const column of trackColumns(w, h)) expect(trackColumn(trackWidthOf(column, w, h), false, w, h, w)).toBe(column);
    }
  });
  it('has three sizes on a phone held upright and two everywhere else', () => {
    expect(trackColumns(393, 852)).toEqual(['tiles', 'narrow', 'wide']);
    expect(trackColumns(852, 393)).toEqual(['narrow', 'wide']);
    expect(trackColumns(820, 1180)).toEqual(['narrow', 'wide']);
  });
  it('takes the size nearest to where the edge has been dragged, past either end too', () => {
    const phone = trackColumns(393, 852);
    expect(draggedColumn(phone, widths, 76, 10)).toBe('tiles');
    expect(draggedColumn(phone, widths, 76, 20)).toBe('narrow');
    expect(draggedColumn(phone, widths, 76, 80)).toBe('wide');
    expect(draggedColumn(phone, widths, 76, 300)).toBe('wide');
    expect(draggedColumn(phone, widths, 190, -40)).toBe('wide');
    expect(draggedColumn(phone, widths, 190, -60)).toBe('narrow');
    expect(draggedColumn(phone, widths, 190, -300)).toBe('tiles');
    expect(draggedColumn(trackColumns(1440, 900), widths, 190, -300)).toBe('narrow');
  });
  it('is only a drag that goes clearly sideways', () => {
    expect(isColumnDrag(12, 3)).toBe(true);
    expect(isColumnDrag(-12, 3)).toBe(true);
    expect(isColumnDrag(6, 0)).toBe(false);
    expect(isColumnDrag(20, 15)).toBe(false);
  });
});

describe('scrollToShow', () => {
  it('leaves what already shows where it is', () => {
    expect(scrollToShow({ top: 40, height: 100 }, 400, 16)).toBe(0);
  });

  it('scrolls down until the end of it shows, or to its top when it is taller than the view', () => {
    expect(scrollToShow({ top: 380, height: 100 }, 400, 16)).toBe(96);
    expect(scrollToShow({ top: 380, height: 600 }, 400, 16)).toBe(364);
  });

  it('scrolls up to one above the view', () => {
    expect(scrollToShow({ top: -50, height: 100 }, 400, 16)).toBe(-66);
  });
});

describe('listOpensAt', () => {
  it('opens at the top when the row picked shows from there', () => {
    expect(listOpensAt({ top: 30, height: 60 }, 800, 32, false)).toBe(0);
    expect(listOpensAt({ top: 0, height: 60 }, 800, 32, false)).toBe(0);
    expect(listOpensAt({ top: 700, height: 60 }, 800, 32, false)).toBe(0);
  });

  it('opens far enough down to show one that is below', () => {
    expect(listOpensAt({ top: 780, height: 60 }, 800, 32, false)).toBe(72);
  });

  it('leaves half the view for one whose settings open under it, even when the row itself shows from the top', () => {
    expect(listOpensAt({ top: 240, height: 60 }, 800, 32, true)).toBe(0);
    expect(listOpensAt({ top: 700, height: 60 }, 800, 32, true)).toBe(332);
    expect(listOpensAt({ top: 1000, height: 60 }, 800, 32, true)).toBe(632);
  });
});

describe('editorLeaves', () => {
  it("leaves the picked track's row, or less on a short phone where the editor needs the height", () => {
    expect(editorLeaves(80, 620)).toBe(92);
    expect(editorLeaves(80, 480)).toBe(40);
    expect(editorLeaves(80, 300)).toBe(0);
  });
});

describe('the drawer with effects over the keys', () => {
  it('is made taller, leaving some of the window above it', () => {
    expect(drawerWithEffects(900, 344)).toBe(530);
    expect(drawerWithEffects(633, 316)).toBe(453);
  });

  it('is never made shorter than it was', () => {
    expect(drawerWithEffects(900, 600)).toBe(600);
  });
});
