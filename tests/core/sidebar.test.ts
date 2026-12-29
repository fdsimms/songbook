import { describe, expect, it } from 'vitest';
import { isSidebarRoute, isSidebarSection, isTabSection, sidebarMove } from '../../src/core/sidebar';

describe('the sidebar', () => {
  it('lists the sections, not a song or an album', () => {
    expect(isSidebarSection('/')).toBe(true);
    expect(isSidebarSection('/scraps')).toBe(true);
    expect(isSidebarSection('/settings')).toBe(true);
    expect(isSidebarSection('/song/abc')).toBe(false);
    expect(isSidebarSection('/album/abc')).toBe(false);
    expect(isSidebarSection('/deleted')).toBe(false);
  });

  it("has the tab bar's five among them", () => {
    expect(isTabSection('/')).toBe(true);
    expect(isTabSection('/guitar')).toBe(true);
    expect(isTabSection('/ear')).toBe(true);
    expect(isTabSection('/settings')).toBe(false);
    expect(isTabSection('/activity')).toBe(false);
  });

  it('knows a section by its route name in the root stack', () => {
    expect(isSidebarRoute('(tabs)')).toBe(true);
    expect(isSidebarRoute('settings')).toBe(true);
    expect(isSidebarRoute('activity')).toBe(true);
    expect(isSidebarRoute('song/[id]')).toBe(false);
    expect(isSidebarRoute('font')).toBe(false);
  });

  it('keeps the tabs at the bottom and one section on them at most', () => {
    expect(sidebarMove('/', '/scraps')).toBe('switchTab');
    expect(sidebarMove('/scraps', '/')).toBe('switchTab');
    expect(sidebarMove('/scraps', '/settings')).toBe('push');
    expect(sidebarMove('/settings', '/activity')).toBe('replace');
    expect(sidebarMove('/settings', '/')).toBe('closeToTab');
    expect(sidebarMove('/activity', '/ear')).toBe('closeToTab');
    expect(sidebarMove('/ear', '/ear')).toBe('none');
    expect(sidebarMove('/', '/')).toBe('none');
    expect(sidebarMove('/song/abc', '/settings')).toBe('push');
    expect(sidebarMove('/song/abc', '/scraps')).toBe('closeToTab');
  });
});
