import { describe, expect, it } from 'vitest';
import { HAND, NO_HAND, cardNote, cardText, deal, dealCards, dealFor, putCard, toggleHeld, type DealCard } from '../../src/core/scrapDeal';
import { newScrap, type Scrap } from '../../src/core/scraps';

const NOW = new Date(2026, 11, 24, 12);
const scrap = (id: string, text: string): Scrap => ({ ...newScrap(text, [], NOW), id });
/** A made-up order: always the first of what's left. */
const first = () => 0;
const all = { rhymes: false, sameLength: false };

describe('dealFor', () => {
  const lyrics = '[Verse]\nKeep the light on low\n\n\n[Chorus]\n';

  it('goes with the line above an empty one, and with the line itself when it has words', () => {
    expect(dealFor(lyrics, lyrics.indexOf('low') + 4)).toEqual({ word: 'low', syllables: 5 });
    expect(dealFor(lyrics, lyrics.indexOf('low'))).toEqual({ word: 'low', syllables: 5 });
  });

  it("has nothing to go with on a section's first line", () => {
    expect(dealFor(lyrics, lyrics.length)).toEqual({ word: '', syllables: 0 });
  });
});

describe('dealCards', () => {
  const to = { word: 'low', syllables: 5 };

  it('is every line of the scraps of words, headings, chords and blank lines passed over', () => {
    const cards = dealCards([scrap('a', '[Verse]\nDown the gravel road\n\n[G] [D]\nCold coffee'), scrap('b', '')], '', to, all);
    expect(cards.map((c) => c.text)).toEqual(['Down the gravel road', 'Cold coffee']);
    expect(cards.map((c) => c.id)).toEqual(['a:1', 'a:4']);
  });

  it('leaves out a recording, whose words more often say what it is', () => {
    expect(dealCards([{ ...scrap('a', 'Walking home melody'), audio: 'a.m4a', duration: 3 }], '', to, all)).toEqual([]);
  });

  it('leaves out a line that is already in the lyrics, and one written down twice', () => {
    expect(dealCards([scrap('a', 'Down the road'), scrap('b', 'down the road!'), scrap('c', 'Cold coffee')], '[G]Cold coffee', to, all).map((c) => c.id)).toEqual(['a:0']);
  });

  it('keeps the ones that rhyme, and says which only share the vowel', () => {
    const cards = dealCards([scrap('a', 'Nowhere left to go'), scrap('b', 'Down the gravel road'), scrap('c', 'Cold coffee')], '', to, { rhymes: true, sameLength: false });
    expect(cards.map((c) => [c.id, c.rhyme])).toEqual([['a:0', 'full'], ['b:0', 'near']]);
  });

  it('keeps the ones a syllable either way in length', () => {
    const cards = dealCards([scrap('a', 'Nowhere to go'), scrap('b', 'Nowhere left on this whole road to go'), scrap('c', 'Cold')], '', to, { rhymes: false, sameLength: true });
    expect(cards.map((c) => c.id)).toEqual(['a:0']);
  });

  it('leaves nothing out when there is no line to go with', () => {
    expect(dealCards([scrap('a', 'Cold coffee')], '', { word: '', syllables: 0 }, { rhymes: true, sameLength: true })).toHaveLength(1);
  });
});

describe('deal', () => {
  const cards = 'abcdefg'.split('').map((id): DealCard => ({ id, scrap: scrap(id, id), text: id, syllables: 1, rhyme: null }));

  it('deals three, and three others next time', () => {
    const one = deal(NO_HAND, cards, first);
    const two = deal(one, cards, first);
    expect(one.cards).toHaveLength(HAND);
    expect(two.cards).toHaveLength(HAND);
    expect(two.cards.some((id) => one.cards.includes(id))).toBe(false);
  });

  it('comes round to every one before any twice', () => {
    let hand = NO_HAND;
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      hand = deal(hand, cards, Math.random);
      hand.cards.forEach((id) => seen.add(id));
    }
    expect(seen.size).toBe(7);
  });

  it('holds on to a card, in its place', () => {
    const one = deal(NO_HAND, cards, first);
    const kept = one.cards[1];
    const two = deal(toggleHeld(one, kept), cards, first);
    expect(two.cards[1]).toBe(kept);
    expect(new Set(two.cards).size).toBe(HAND);
    expect(toggleHeld(toggleHeld(one, kept), kept).held).toEqual([]);
  });

  it('drops a held card that no longer fits, and deals what there is', () => {
    const one = toggleHeld(deal(NO_HAND, cards, first), 'zzz');
    const few = deal(one, cards.slice(0, 2), first);
    expect([...few.cards].sort()).toEqual(['a', 'b']);
    expect(few.held).toEqual([]);
    expect(deal(one, [], first).cards).toEqual([]);
  });
});

describe('a card', () => {
  const card: DealCard = { id: 'a', scrap: scrap('a', ''), text: '[G]Nowhere left to go', syllables: 5, rhyme: 'full' };

  it('says why it was dealt', () => {
    const to = { word: 'low', syllables: 5 };
    expect(cardNote(card, to, false)).toBe('Rhymes with "low"');
    expect(cardNote({ ...card, rhyme: 'near' }, to, false)).toBe('Nearly rhymes with "low"');
    expect(cardNote({ ...card, rhyme: null, syllables: 1 }, to, false)).toBe('1 syllable');
    expect(cardNote(card, to, true)).toBe('Holding on to this one');
    expect(cardText(card)).toBe('Nowhere left to go');
  });

  it('goes on the empty line the caret is on, or under one with words', () => {
    expect(putCard('One\n\nThree', 4, 'Two')).toEqual({ lyrics: 'One\nTwo\nThree', cursor: 7 });
    expect(putCard('One\nThree', 1, 'Two').lyrics).toBe('One\nTwo\nThree');
    expect(putCard('One', 0, 'Two').lyrics).toBe('One\nTwo');
  });
});
