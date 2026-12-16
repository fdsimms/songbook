import { describe, expect, it } from 'vitest';
import { isSidebarRoute, isSidebarSection, sidebarMove } from '../../src/core/sidebar';

describe('the sidebar', () => {
  it('lists the sections, not a song or an album', () => {
    expect(isSidebarSection('/')).toBe(true);
    expect(isSidebarSection('/scraps')).toBe(true);
    expect(isSidebarSection('/settings')).toBe(true);
    expect(isSidebarSection('/song/abc')).toBe(false);
    expect(isSidebarSection('/album/abc')).toBe(false);
    expect(isSidebarSection('/deleted')).toBe(false);
  });

  it('knows a section by its route name', () => {
    expect(isSidebarRoute('index')).toBe(true);
    expect(isSidebarRoute('scraps')).toBe(true);
    expect(isSidebarRoute('song/[id]')).toBe(false);
    expect(isSidebarRoute('font')).toBe(false);
  });

  it('keeps the song list at the bottom and one section on it at most', () => {
    expect(sidebarMove('/', '/scraps')).toBe('push');
    expect(sidebarMove('/scraps', '/settings')).toBe('replace');
    expect(sidebarMove('/settings', '/')).toBe('dismissToList');
    expect(sidebarMove('/ear', '/ear')).toBe('none');
    expect(sidebarMove('/', '/')).toBe('none');
  });
});
