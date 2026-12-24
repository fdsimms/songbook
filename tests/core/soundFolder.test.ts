import { describe, expect, it } from 'vitest';
import { addSoundsTitle, folderContents, notDownloadedLine } from '../../src/core/soundFolder';

const file = (name: string, isFolder = false) => ({ uri: `file:///x/${name}`, name, isFolder });

describe('a folder of sounds', () => {
  it('lists folders, then audio files by name, and counts what is not downloaded', () => {
    const got = folderContents([file('hit 10.wav'), file('hit 2.WAV'), file('notes.txt'), file('Loops', true), file('.DS_Store'), file('.kick.wav.icloud'), file('.readme.txt.icloud')]);
    expect(got.folders.map((f) => f.name)).toEqual(['Loops']);
    expect(got.sounds.map((f) => f.name)).toEqual(['hit 2.WAV', 'hit 10.wav']);
    expect(got.notDownloaded).toBe(1);
  });

  it('says what the button adds and what is missing', () => {
    expect(addSoundsTitle(0)).toBe('Add sounds');
    expect(addSoundsTitle(1)).toBe('Add 1 sound');
    expect(addSoundsTitle(2)).toBe('Add 2 sounds');
    expect(notDownloadedLine(0)).toBeNull();
    expect(notDownloadedLine(1)).toContain("sound in this folder isn't");
  });
});
