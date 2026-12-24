'use client';

import type { CSSProperties } from 'react';
import type { TCardArtMap } from '@/lib/cardArt';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import { DECK_RULES } from '@/lib/cardGame/deck/rules';
import { HAND_LABELS, type ITestHand } from '@/lib/cardGame/deck/stats';
import { useCssHandles } from '@/hooks/useCssHandles';
import GameCard from '../../../GameCard';
import TestHandHandles from './handles';

interface IProps {
  hand: ITestHand;
  /** Exact chance (0 to 1) of a stuck hand with this deck. */
  chance: number;
  /** Deals again; a new value replays the deal. */
  seed: number;
  art: TCardArtMap;
  families: Record<string, string>;
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const TestHand = ({ hand, chance, seed, art, families }: IProps) => {
  const handles = useCssHandles(TestHandHandles);
  const percent = Math.round(chance * 100);
  const middle = (hand.cards.length - 1) / 2;
  const [low, high] = DECK_RULES.handMana;

  return (
    <>
      <ul className={handles.deckBuilderHand}>
        {hand.cards.map((cardId, index) => (
          <li
            key={`${seed}-${index}`}
            className={handles.deckBuilderHandCard}
            style={{ '--m': index - middle, '--k': index } as CSSProperties}
          >
            <GameCard
              card={CARDS[cardId]}
              artMap={art}
              family={families[cardId]}
            />
          </li>
        ))}
      </ul>
      <div className={handles.deckBuilderHandNote} aria-live="polite">
        <b className={handles.deckBuilderHandVerdict}>
          {HAND_LABELS[hand.problem ?? 'fine']}
        </b>
        {plural(hand.mana, 'veio', 'veios')},{' '}
        {plural(hand.creatures, 'criatura', 'criaturas')} e{' '}
        {plural(hand.spells, 'feitiço', 'feitiços')}. Com este baralho,{' '}
        {percent < 1 ? 'menos de 1' : percent} em cada 100 mãos{' '}
        {percent <= 1 ? 'vem travada' : 'vêm travadas'}: menos de {low} ou mais
        de {high} veios, ou nenhuma criatura.
      </div>
    </>
  );
};

export default TestHand;
