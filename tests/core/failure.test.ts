import { describe, expect, it } from 'vitest';
import { errorDetail, errorReport, failureText, stoppedBecause, stoppedMessage, fixedInSettingsApp, IN_SETTINGS_APP, unreadFilesText, unreadSongText } from '../../src/core/failure';

describe('errorDetail', () => {
  it("cuts an Expo native error down to its last cause", () => {
    const e = new Error("Calling the 'mix' function has failed\n→ Caused by: The mix couldn't be made.");
    expect(errorDetail(e)).toBe("The mix couldn't be made.");
  });

  it('keeps only the innermost cause of a chain', () => {
    const e = new Error("Calling the 'write' function has failed\n→ Caused by: Couldn't write a/b\n→ Caused by: The disk is full.");
    expect(errorDetail(e)).toBe('The disk is full.');
  });

  it('puts the text on one line and ends it with a period', () => {
    expect(errorDetail(new Error('  no such\nfile  '))).toBe('no such file.');
    expect(errorDetail(new Error('Try again in a moment!'))).toBe('Try again in a moment!');
  });

  it('reads strings and other thrown values, and says nothing for none', () => {
    expect(errorDetail('Out of space')).toBe('Out of space.');
    expect(errorDetail(42)).toBe('42.');
    expect(errorDetail(undefined)).toBe('');
    expect(errorDetail(null)).toBe('');
    expect(errorDetail(new Error(''))).toBe('');
  });
});

describe('failureText', () => {
  it('says what failed, then the reason', () => {
    const e = new Error("Calling the 'record' function has failed\n→ Caused by: No microphone is available.");
    expect(failureText("Couldn't start recording.", e)).toBe("Couldn't start recording. No microphone is available.");
  });

  it('is only what failed when the error has no text', () => {
    expect(failureText("Couldn't make the song.", new Error(''))).toBe("Couldn't make the song.");
    expect(failureText("Couldn't make the song.", undefined)).toBe("Couldn't make the song.");
  });
});

describe('stoppedMessage', () => {
  it('says why the engine stopped and that a recording was kept', () => {
    expect(stoppedMessage('interrupted', true)).toBe('Recording stopped because a call or another app took over the audio. What was recorded is saved.');
    expect(stoppedMessage('route', false)).toBe('Playback stopped because the sound moved to a different speaker or headphones.');
    expect(stoppedMessage('taken', true)).toBe('Recording stopped because something else in Tinpan started playing or recording. What was recorded is saved.');
    expect(stoppedMessage('storage', true)).toBe("Recording stopped because there's no space left on this device. What was recorded is saved. Free up some space before recording again.");
  });
});

describe('what only the Settings app can put right', () => {
  it('is known by how its message ends, wrapped in another or not', () => {
    expect(fixedInSettingsApp(`Tinpan can't use the microphone. ${IN_SETTINGS_APP}`)).toBe(true);
    expect(fixedInSettingsApp(failureText("Couldn't play the original.", new Error(`Tinpan can't use Apple Music. ${IN_SETTINGS_APP}`)))).toBe(true);
    expect(fixedInSettingsApp("Couldn't play the original. You can turn this off in Settings.")).toBe(false);
  });
});

describe('unreadSongText', () => {
  it('says a damaged file is damaged, and otherwise the reason', () => {
    let damaged: unknown;
    try {
      JSON.parse('{"id":');
    } catch (e) {
      damaged = e;
    }
    expect(unreadSongText(damaged)).toBe("The song's file is damaged, so its words and tracks can't be shown. Its recordings are still in its folder.");
    expect(unreadSongText(new Error('The file is not here'))).toBe('It may still be downloading from iCloud Drive. The file is not here.');
  });
});

describe('errorReport', () => {
  it('says where it broke and why, with code lines only from the trace', () => {
    const e = new Error("Cannot read property 'x' of null");
    e.stack = "TypeError: Cannot read property 'x' of null\n    at Mixer (index.bundle:12:3)\nmy secret lyric\n    at Row (index.bundle:20:1)";
    expect(errorReport(e, { screen: 'song/[id]', version: '1.0.0', system: 'ios 26.1' }).split('\n')).toEqual([
      'Tinpan stopped working on a screen',
      'Screen: song/[id]',
      'Version: 1.0.0',
      'System: ios 26.1',
      "Error: Cannot read property 'x' of null.",
      'at Mixer (index.bundle:12:3)',
      'at Row (index.bundle:20:1)',
    ]);
  });
  it('copes with something thrown that is not an error', () => {
    expect(errorReport('nope', { screen: 'settings', version: '1.0.0', system: 'web' })).toContain('Error: nope.');
  });
});

describe('unreadFilesText', () => {
  it('says how many, one or several', () => {
    expect(unreadFilesText(1, 'song')).toBe("1 song is still downloading from iCloud, or couldn't be read.");
    expect(unreadFilesText(2, 'saved sound')).toBe("2 saved sounds are still downloading from iCloud, or couldn't be read.");
  });
});

describe('stoppedBecause', () => {
  it('ends a sentence of its own', () => {
    expect(stoppedBecause('taken')).toBe('something else in Tinpan started playing or recording');
  });
});
