import { describe, expect, it } from 'vitest';
import { chordSheetHtml } from '../../src/core/printSheet';

const song = { title: 'Porch <Light>', key: 'G', bpm: 92, beatsPerBar: 4, capo: 2, lyrics: '[Verse]\n[G]Leave the porch light [Em]on\n\n[Chorus]\nAll the roads' };

describe('chordSheetHtml tuning', () => {
  it('names a tuning that is not standard, and says nothing for standard', () => {
    expect(chordSheetHtml({ ...song, tuning: [2, 9, 2, 7, 11, 4] })).toContain('<div class="fact">Drop D tuning</div>');
    expect(chordSheetHtml({ ...song, tuning: [4, 9, 2, 7, 11, 4] })).not.toContain('tuning');
  });
});

describe('chordSheetHtml', () => {
  const html = chordSheetHtml(song, (c) => c.toLowerCase());

  it('escapes the title and puts each fact on its own line', () => {
    expect(html).toContain('<h1>Porch &lt;Light&gt;</h1>');
    expect(html).toContain('<div class="fact">Key of G</div><div class="fact">Capo 2</div><div class="fact">92 BPM</div>');
  });

  it('puts each chord over its word, as chordText shows it', () => {
    expect(html).toContain('<span class="c">g </span><span class="t">Leave </span>');
    expect(html).toContain('<span class="c">em </span><span class="t">on</span>');
    expect(html).toContain('<span class="c">&nbsp;</span><span class="t">porch </span>');
  });

  it('keeps each section together, and leaves chord space off lines with none', () => {
    expect(html.match(/<section>/g)).toHaveLength(2);
    expect(html).toContain('<section><h2>Chorus</h2><div class="line"><span class="w"><span class="t">All </span>');
  });

  it('leaves out facts that are not set', () => {
    const plain = chordSheetHtml({ title: 'X', key: '', bpm: null, beatsPerBar: 4, lyrics: 'la' });
    expect(plain).toContain('<div class="facts"></div>');
  });

  it('names the artist of a cover, and only a cover', () => {
    const base = { title: 'X', key: '', bpm: null, beatsPerBar: 4, lyrics: 'la', artist: 'Oasis' };
    expect(chordSheetHtml({ ...base, kind: 'cover' })).toContain('<div class="fact">Oasis</div>');
    expect(chordSheetHtml(base)).not.toContain('Oasis');
  });
});

describe('chordSheetHtml repeats', () => {
  it('prints a bare heading with the lines of the section it repeats', () => {
    const html = chordSheetHtml({ ...song, lyrics: '[Chorus]\n[G]All the roads\n\n[Verse]\nla\n\n[Chorus]' });
    const chorus = '<section><h2>Chorus</h2><div class="line"><span class="w"><span class="c">G </span><span class="t">All </span></span>';
    expect(html.split(chorus)).toHaveLength(3);
  });
});
