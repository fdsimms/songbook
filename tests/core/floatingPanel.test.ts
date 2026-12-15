import { describe, expect, it } from 'vitest';
import { PANEL_MIN, fitPanel, movePanel, parsePanels, resizePanel, startPanel } from '../../src/core/floatingPanel';

const area = { width: 1000, height: 700 };

describe('fitPanel', () => {
  it('keeps a panel that fits where it is', () => {
    expect(fitPanel({ x: 100, y: 50, width: 500, height: 600 }, area)).toEqual({ x: 100, y: 50, width: 500, height: 600 });
  });
  it('pulls a panel back inside every edge', () => {
    expect(fitPanel({ x: -40, y: -10, width: 500, height: 600 }, area)).toMatchObject({ x: 0, y: 0 });
    expect(fitPanel({ x: 900, y: 600, width: 500, height: 600 }, area)).toMatchObject({ x: 500, y: 100 });
  });
  it('raises a panel to the smallest size and trims one bigger than the area', () => {
    expect(fitPanel({ x: 0, y: 0, width: 100, height: 100 }, area)).toMatchObject(PANEL_MIN);
    expect(fitPanel({ x: 0, y: 0, width: 2000, height: 2000 }, area)).toEqual({ x: 0, y: 0, ...area });
  });
  it('shrinks to a window smaller than the smallest size', () => {
    expect(fitPanel({ x: 0, y: 0, width: 500, height: 500 }, { width: 380, height: 300 })).toEqual({ x: 0, y: 0, width: 380, height: 300 });
  });
});

describe('startPanel', () => {
  it('opens centered across and near the top', () => {
    const r = startPanel(area, { width: 560, height: 640 });
    expect(r.x).toBe(220);
    expect(r.y).toBeLessThan(100);
    expect(r).toMatchObject({ width: 560, height: 640 });
  });
  it('fits a window narrower than the panel', () => {
    expect(startPanel({ width: 500, height: 500 }, { width: 560, height: 640 })).toEqual({ x: 0, y: 0, width: 500, height: 500 });
  });
});

describe('movePanel', () => {
  const start = { x: 200, y: 100, width: 500, height: 500 };
  it('moves by the drag', () => {
    expect(movePanel(start, 30, -20, area)).toEqual({ ...start, x: 230, y: 80 });
  });
  it('stops at the edges', () => {
    expect(movePanel(start, 900, 900, area)).toEqual({ ...start, x: 500, y: 200 });
    expect(movePanel(start, -900, -900, area)).toEqual({ ...start, x: 0, y: 0 });
  });
});

describe('resizePanel', () => {
  const start = { x: 200, y: 100, width: 500, height: 500 };
  it('moves the bottom right corner and leaves the top left', () => {
    expect(resizePanel(start, 50, -40, area)).toEqual({ x: 200, y: 100, width: 550, height: 460 });
  });
  it('stops at the smallest size and at the edges', () => {
    expect(resizePanel(start, -500, -500, area)).toEqual({ x: 200, y: 100, ...PANEL_MIN });
    expect(resizePanel(start, 900, 900, area)).toEqual({ x: 200, y: 100, width: 800, height: 600 });
  });
});

describe('parsePanels', () => {
  it('reads the panels and drops what is not one', () => {
    expect(parsePanels({ notes: { x: 1, y: 2, width: 3, height: 4 }, bad: { x: 'a' }, worse: 5, nan: { x: NaN, y: 0, width: 1, height: 1 } })).toEqual({ notes: { x: 1, y: 2, width: 3, height: 4 } });
  });
  it('gives none for anything else', () => {
    expect(parsePanels(null)).toEqual({});
    expect(parsePanels([1])).toEqual({});
    expect(parsePanels('x')).toEqual({});
  });
});
