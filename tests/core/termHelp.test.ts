import { describe, expect, it } from 'vitest';
import { EFFECT_NAME } from '../../src/core/trackPanel';
import { LINE_NAME } from '../../src/core/lines';
import { MIX_CHECKS } from '../../src/core/mixCheck';
import { TERM_HELP, checkTerm, type TermId } from '../../src/core/termHelp';

const ids = Object.keys(TERM_HELP) as TermId[];
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);
// Words this app's copy doesn't use: British spellings and phrasings that crept in elsewhere.
const BRITISH = /\b(colour|behaviour|favourite|centre|metre|grey|whilst|mum|realise|organise|recognise|analyse|honour|neighbour|programme|licence)\b/i;

describe('term help', () => {
  it('explains every term the issue lists', () => {
    for (const id of ['reverb', 'echo', 'eq', 'compression', 'deEsser', 'gate', 'saturation', 'distortion', 'amp', 'bitcrusher', 'transientShaper', 'autoWah', 'filter', 'width', 'reverbSend', 'echoSend', 'songReverb', 'songEcho', 'wholeMix', 'loudness', 'loudestPeak'] as TermId[]) {
      expect(TERM_HELP[id], id).toBeDefined();
    }
  });

  it('has one explanation for each effect on a track, named as the panel names it', () => {
    for (const key of Object.keys(EFFECT_NAME) as (keyof typeof EFFECT_NAME)[]) {
      expect(TERM_HELP[key as TermId], key).toBeDefined();
      expect(TERM_HELP[key as TermId].name).toBe(EFFECT_NAME[key]);
    }
  });

  it('names the sends as the track panel does', () => {
    expect(TERM_HELP.reverbSend.name).toBe(LINE_NAME.send);
    expect(TERM_HELP.echoSend.name).toBe(LINE_NAME.echoSend);
  });

  it('has an explanation for each of the six checks, named as Check the mix names them', () => {
    expect(MIX_CHECKS).toHaveLength(6);
    for (const { kind, name } of MIX_CHECKS) {
      expect(TERM_HELP[checkTerm(kind)].name).toBe(name);
    }
    expect(new Set(MIX_CHECKS.map((c) => checkTerm(c.kind))).size).toBe(6);
  });

  it.each(ids)('%s follows the copy rules', (id) => {
    const { name, text } = TERM_HELP[id];
    expect(name.trim()).not.toBe('');
    for (const s of [name, text]) {
      expect(s).not.toMatch(/—|–/); // no em or en dashes
      expect(s).not.toMatch(/ · /);
      expect(s).not.toMatch(BRITISH);
      expect(s).toBe(s.trim());
    }
    // Two or three sentences, short enough for a phone screen.
    expect(sentences(text).length).toBeGreaterThanOrEqual(2);
    expect(sentences(text).length).toBeLessThanOrEqual(4);
    expect(text.length).toBeLessThanOrEqual(330);
    expect(text.length).toBeGreaterThanOrEqual(80);
  });

  it('never repeats the same text for two terms', () => {
    expect(new Set(ids.map((id) => TERM_HELP[id].text)).size).toBe(ids.length);
  });
});
