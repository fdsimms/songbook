import { describe, expect, it } from 'vitest';
import { inboxDetails, inboxItems } from '../../src/core/inbox';
import { pathOfUri, skippedMessage, splitPicked } from '../../src/core/pickedAudio';

const f = (name: string) => ({ path: `/cache/${name}`, name });

describe('splitPicked', () => {
  it('keeps the audio Tinpan can read, in the order picked, and sets the rest aside', () => {
    const { usable, skipped } = splitPicked([f('Bass.WAV'), f('Porch.band'), f('Guitar.m4a'), f('Click.mid')]);
    expect(usable.map((u) => u.name)).toEqual(['Bass.WAV', 'Guitar.m4a']);
    expect(skipped.map((u) => u.name)).toEqual(['Porch.band', 'Click.mid']);
  });
});

describe('skippedMessage', () => {
  it('says nothing when every file was added', () => {
    expect(skippedMessage([])).toBeNull();
  });
  it('names each file and where to get one Tinpan reads', () => {
    expect(skippedMessage([f('Porch.band')])).toBe(
      "Porch.band isn't an audio file Tinpan can use. It reads m4a, caf, wav, aif, aiff, mp3, aac and flac. In GarageBand, use Share, then Song to Files, to make one.",
    );
    expect(skippedMessage([f('a.mid'), f('b.mid')])).toContain('a.mid, b.mid aren\'t an audio file');
  });
});

describe('pathOfUri', () => {
  it('turns a file URL into a path, undoing the encoding', () => {
    expect(pathOfUri('file:///var/cache/My%20song.m4a')).toBe('/var/cache/My song.m4a');
  });
});

describe('inboxDetails', () => {
  it('is what the inbox list reads back as the name and time', () => {
    const now = new Date(2026, 11, 14, 10);
    const [item] = inboxItems(['a.wav'], { 'a.json': inboxDetails('Bass', now) });
    expect(item).toMatchObject({ name: 'Bass', sharedAt: now.toISOString() });
  });
});
