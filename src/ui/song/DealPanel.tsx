import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { unreadFilesText } from '../../core/failure';
import { NO_HAND, cardNote, cardText, deal, dealCards, dealFor, toggleHeld, type DealCard, type DealFor } from '../../core/scrapDeal';
import type { Song } from '../../core/types';
import { useApp } from '../../state/AppState';
import { noteScrapUsed, useScraps } from '../../state/useScraps';
import { Button, Chip, tap } from '../kit';
import { FaceButton, SCRAP_CORNER, useScrapLook } from '../ScrapFace';
import { DealSkeleton } from '../skeletons/Scraps';
import { dim, size, space, stroke, useColors, weight } from '../theme';
import { CloseTool, ToolButtons, ToolHeader, ToolNote, ToolPanel } from './ToolParts';

/** Deal (src/core/scrapDeal.ts): three lines from Scraps that could go at the caret. `onPut` puts one in the lyrics. */
export function DealPanel({ song, cursor, onPut, onClose }: { song: Pick<Song, 'id' | 'title' | 'lyrics'>; cursor: number; onPut: (card: DealCard) => void; onClose: () => void }) {
  const { storage } = useApp();
  const { scraps, unreadable, loaded, save } = useScraps();
  const { lyrics } = song;
  const [only, setOnly] = useState({ rhymes: true, sameLength: false });
  const [hand, setHand] = useState(NO_HAND);
  const { word, syllables } = dealFor(lyrics, cursor);
  const to: DealFor = useMemo(() => ({ word, syllables }), [word, syllables]);
  const fits = useMemo(() => dealCards(scraps, lyrics, to, only), [scraps, lyrics, to, only]);
  const fitting = fits.map((f) => f.id).join();
  // Dealt when the panel opens, and again when what fits changes: another line, or a choice turned on or off.
  useEffect(() => {
    if (loaded) setHand((h) => deal(h, fits, Math.random));
  }, [loaded, fitting]);
  const cards = hand.cards.flatMap((id) => fits.find((f) => f.id === id) ?? []);
  const more = fits.length - cards.length;
  const none = loaded && fits.length === 0;
  const empty = none && dealCards(scraps, lyrics, { word: '', syllables: 0 }, { rhymes: false, sameLength: false }).length === 0;
  const choices = [...(to.word && only.rhymes ? ['Rhymes'] : []), ...(to.syllables > 0 && only.sameLength ? ['Same length'] : [])];
  const note = empty
    ? "There are no scraps with words that aren't in these lyrics already. Write a line down in Scraps and it can turn up here."
    : none
      ? `No scraps fit this line. Turn off ${choices.join(' or ')} to see more.`
      : more > 0
        ? `${more} more ${more === 1 ? 'fits' : 'fit'}. Tap one to hold on to it.`
        : 'Those are all the ones that fit.';
  return (
    <ToolPanel
      header={
        <ToolHeader title={to.word ? 'Scraps that fit after' : 'Scraps for this line'} strong={to.word ? `"${to.word}"` : undefined}>
          <CloseTool onPress={onClose} />
        </ToolHeader>
      }
      footer={
        empty ? null : (
          <ToolButtons>
            <Button title="Deal again" kind="primary" disabled={!loaded || more === 0} onPress={() => setHand((h) => deal(h, fits, Math.random))} />
            {to.word ? <Chip title="Rhymes" on={only.rhymes} onPress={() => setOnly({ ...only, rhymes: !only.rhymes })} /> : null}
            {to.syllables > 0 ? <Chip title="Same length" on={only.sameLength} onPress={() => setOnly({ ...only, sameLength: !only.sameLength })} /> : null}
          </ToolButtons>
        )
      }
    >
      {loaded ? null : <DealSkeleton />}
      {cards.length > 0 ? (
        <View style={{ gap: space.sm }}>
          {cards.map((card) => (
            <Card
              key={card.id}
              card={card}
              to={to}
              held={hand.held.includes(card.id)}
              onHold={() => {
                tap();
                setHand((h) => toggleHeld(h, card.id));
              }}
              onPut={() => {
                onPut(card);
                // The words are in the song either way: this only notes on the scrap where they went.
                void noteScrapUsed(storage, save, card.scrap, song).catch(() => undefined);
              }}
            />
          ))}
        </View>
      ) : null}
      {loaded ? <ToolNote>{note}</ToolNote> : null}
      {loaded && unreadable > 0 ? <ToolNote>{unreadFilesText(unreadable, 'scrap')}</ToolNote> : null}
    </ToolPanel>
  );
}

/** One dealt line (`DealSkeleton` is laid out as this is), in its scrap's color: tap the words to hold on to it, or put it in the lyrics. */
function Card({ card, to, held, onHold, onPut }: { card: DealCard; to: DealFor; held: boolean; onHold: () => void; onPut: () => void }) {
  const c = useColors();
  const look = useScrapLook(card.scrap);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.md, borderRadius: SCRAP_CORNER, backgroundColor: look.back, borderWidth: stroke.ring, borderColor: held ? c.ink : look.back }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: held }}
        accessibilityHint="Holds on to it when you deal again"
        onPress={onHold}
        style={({ pressed }) => ({ flex: 1, paddingVertical: space.sm, paddingLeft: space.md, gap: space.xxs, cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
      >
        <Text style={{ color: look.ink, fontSize: size.lead, fontWeight: weight.medium }}>{cardText(card)}</Text>
        <Text style={{ color: look.soft, fontSize: size.caption }}>{cardNote(card, to, held)}</Text>
      </Pressable>
      <FaceButton title="Put in lyrics" icon="text.insert" look={look} onPress={onPut} />
    </View>
  );
}
