'use client';

import { useRef } from 'react';
import type { TCardArtMap } from '@/lib/cardArt';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import {
  copyLimit,
  ownedCopies,
  type TCollection,
} from '@/lib/cardGame/deck/collection';
import { DECK_RULES } from '@/lib/cardGame/deck/rules';
import { copiesOf } from '@/lib/cardGame/deck/validate';
import type { ICardDef, IDeckEntry } from '@/lib/cardGame/types';
import { useCssHandles } from '@/hooks/useCssHandles';
import GameCard from '../../../GameCard';
import { CATALOG, PAGE_SIZE, type TBinder } from '../useBinder';
import BinderHandles from './handles';
import { usePreloadArt } from './usePreloadArt';

const RINGS = [90, 120, 350, 380, 610, 640];
/** One wheel turn at a time, even with no leaf to wait for. */
const WHEEL_GAP_MS = 380;
const COLLECTABLE = CATALOG.filter((card) => card.type !== 'resource');

interface IProps {
  binder: TBinder;
  art: TCardArtMap;
  families: Record<string, string>;
  deck: IDeckEntry[];
  collection: TCollection;
  onAdd: (cardId: string, from?: Element) => void;
  onRemove: (cardId: string) => void;
}

const Binder = ({
  binder,
  art,
  families,
  deck,
  collection,
  onAdd,
  onRemove,
}: IProps) => {
  const handles = useCssHandles(BinderHandles);
  const wheeledAt = useRef(-Infinity);
  const { shown, spread, spreads, turning } = binder;
  const owned = COLLECTABLE.filter((card) => collection[card.id]).length;
  const total = CATALOG.length;
  usePreloadArt(
    [spread - 1, spread + 1].flatMap((next) =>
      next < 0
        ? []
        : [...binder.pageCards(next * 2), ...binder.pageCards(next * 2 + 1)]
    ),
    art
  );

  const pocket = (card: ICardDef) => {
    const count = copiesOf(deck, card.id);
    const mine = ownedCopies(collection, CARDS, card.id);
    const limit = copyLimit(collection, CARDS, card.id);
    const full = count >= limit;
    const missing = mine === 0;
    let modifier = '';
    if (missing) modifier = 'missing';
    else if (full) modifier = 'full';

    return (
      <div
        key={card.id}
        className={`${handles.deckBuilderPocket}${
          modifier ? ` ${handles.deckBuilderPocket}--${modifier}` : ''
        }`}
        data-deck-card={card.id}
      >
        <GameCard
          card={card}
          artMap={art}
          family={families[card.id]}
          variant="mini"
          interactive
          className={handles.deckBuilderCard}
          aria-description={missing ? 'Ainda não é sua' : 'Pôr no baralho'}
          data-card-id={card.id}
          data-deck-handle="binder"
          onClick={(event) => onAdd(card.id, event.currentTarget)}
        />
        {missing && (
          <span className={handles.deckBuilderNotOwned}>Ainda não é sua</span>
        )}
        <div className={handles.deckBuilderCopies}>
          <button
            type="button"
            className={handles.deckBuilderStep}
            aria-label={`Tirar uma cópia de ${card.name}`}
            aria-disabled={!count}
            onClick={() => onRemove(card.id)}
          >
            −
          </button>
          {card.type === 'resource' ? (
            <span className={handles.deckBuilderPips}>{count}</span>
          ) : (
            <span
              className={handles.deckBuilderPips}
              role="img"
              aria-label={`${count} no baralho, de ${mine} que você tem`}
            >
              {Array.from({ length: DECK_RULES.maxCopies }, (_, index) => {
                let state = '';
                if (index < count) state = 'on';
                else if (index >= mine) state = 'na';
                return (
                  <i
                    key={index}
                    className={`${handles.deckBuilderPip}${
                      state ? ` ${handles.deckBuilderPip}--${state}` : ''
                    }`}
                  />
                );
              })}
            </span>
          )}
          <button
            type="button"
            className={handles.deckBuilderStep}
            aria-label={`Pôr uma cópia de ${card.name}`}
            aria-disabled={full}
            onClick={(event) =>
              onAdd(
                card.id,
                event.currentTarget.closest('[data-deck-card]') ?? undefined
              )
            }
          >
            +
          </button>
        </div>
      </div>
    );
  };

  const page = (index: number, className = '') => {
    const left = index % 2 === 0;
    const cards = binder.pageCards(index);
    const count =
      shown.length === total
        ? `${total} cartas`
        : `${shown.length} de ${total} cartas`;
    return (
      <div
        className={`${handles.deckBuilderPage} ${handles.deckBuilderPage}--${
          left ? 'left' : 'right'
        }${className}`}
      >
        {left ? (
          <h2 className={handles.deckBuilderPageHead}>
            Seu fichário
            <small className={handles.deckBuilderPageNote}>{count}</small>
          </h2>
        ) : (
          <p className={handles.deckBuilderPageHead}>
            <small className={handles.deckBuilderPageNote}>
              {shown.length
                ? `Folha ${Math.floor(index / 2) + 1} de ${spreads}`
                : ''}
            </small>
            <small className={handles.deckBuilderPageNote}>
              {owned === COLLECTABLE.length
                ? 'Você tem todas'
                : `Você tem ${owned}`}
            </small>
          </p>
        )}
        <div className={handles.deckBuilderGrid}>
          {cards.map(pocket)}
          {Array.from({ length: PAGE_SIZE - cards.length }, (_, slot) => (
            <div
              key={`empty-${slot}`}
              className={`${handles.deckBuilderPocket} ${handles.deckBuilderPocket}--empty`}
            />
          ))}
        </div>
      </div>
    );
  };

  // While the leaf is in the air, the page it will cover keeps the old cards.
  const leftPage = turning?.forward ? turning.from * 2 : spread * 2;
  const rightPage =
    turning && !turning.forward ? turning.from * 2 + 1 : spread * 2 + 1;

  return (
    <>
      <div
        className={handles.deckBuilderBinder}
        onWheel={(event) => {
          if (turning || Math.abs(event.deltaY) < 8) return;
          if (event.timeStamp - wheeledAt.current < WHEEL_GAP_MS) return;
          wheeledAt.current = event.timeStamp;
          binder.turn(Math.sign(event.deltaY));
        }}
      >
        {page(leftPage)}
        {page(rightPage)}
        {turning && (
          <div
            key={`${turning.from}-${spread}`}
            className={`${handles.deckBuilderLeaf} ${handles.deckBuilderLeaf}--${
              turning.forward ? 'forward' : 'back'
            }`}
            aria-hidden="true"
            inert
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget) binder.endTurn();
            }}
          >
            {page(turning.forward ? turning.from * 2 + 1 : spread * 2 + 1)}
            {page(turning.forward ? spread * 2 : turning.from * 2)}
          </div>
        )}
        <div className={handles.deckBuilderRings} aria-hidden="true">
          {RINGS.map((top) => (
            <i key={top} style={{ top }} />
          ))}
        </div>
        {!shown.length && (
          <div className={handles.deckBuilderNone}>
            <p>Nenhuma carta assim no fichário.</p>
            <button
              type="button"
              className={handles.deckBuilderPagerButton}
              onClick={binder.clear}
            >
              Tirar os filtros
            </button>
          </div>
        )}
      </div>

      <div className={handles.deckBuilderPager}>
        <button
          type="button"
          className={handles.deckBuilderPagerButton}
          aria-disabled={!spread}
          onClick={() => binder.turn(-1)}
        >
          Anterior
        </button>
        <input
          type="range"
          className={handles.deckBuilderPagerRange}
          min={1}
          max={spreads}
          value={spread + 1}
          aria-label="Folha do fichário"
          aria-valuetext={`Folha ${spread + 1} de ${spreads}`}
          onChange={(event) => binder.jump(Number(event.target.value) - 1)}
        />
        <button
          type="button"
          className={handles.deckBuilderPagerButton}
          aria-disabled={spread >= spreads - 1}
          onClick={() => binder.turn(1)}
        >
          Próxima
        </button>
      </div>
    </>
  );
};

export default Binder;
