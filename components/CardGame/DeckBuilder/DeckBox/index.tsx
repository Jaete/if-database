'use client';

import { Fragment, useEffect, useRef } from 'react';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import { copyLimit, type TCollection } from '@/lib/cardGame/deck/collection';
import { DECK_RULES } from '@/lib/cardGame/deck/rules';
import { deckSizeOf, sizeMessage } from '@/lib/cardGame/deck/validate';
import type { ICardDef, IDeckEntry } from '@/lib/cardGame/types';
import { useCssHandles } from '@/hooks/useCssHandles';
import { ManaGemIcon } from '../../../Icons';
import DeckBoxHandles from './handles';

const COLLATOR = new Intl.Collator('pt-BR');
const TYPE_ORDER = ['resource', 'creature', 'spell'];
const costOf = (card: ICardDef) => card.cost.generic ?? 0;

/** The card that just went in; `nonce` replays its drop. */
export interface IFresh {
  cardId: string;
  nonce: number;
}

interface IProps {
  deck: IDeckEntry[];
  collection: TCollection;
  /** A dragged card is over the box. */
  over: boolean;
  fresh: IFresh | null;
  onAdd: (cardId: string) => void;
  onRemove: (cardId: string) => void;
  onSee: (card: ICardDef) => void;
}

const DeckBox = ({
  deck,
  collection,
  over,
  fresh,
  onAdd,
  onRemove,
  onSee,
}: IProps) => {
  const handles = useCssHandles(DeckBoxHandles);
  const trayRef = useRef<HTMLDivElement>(null);
  const size = deckSizeOf(deck);
  const rows = deck
    .flatMap(({ cardId, count }) =>
      CARDS[cardId] ? [{ card: CARDS[cardId], count }] : []
    )
    .sort(
      (a, b) =>
        costOf(a.card) - costOf(b.card) ||
        TYPE_ORDER.indexOf(a.card.type) - TYPE_ORDER.indexOf(b.card.type) ||
        COLLATOR.compare(a.card.name, b.card.name)
    );

  useEffect(() => {
    if (!fresh) return;
    trayRef.current
      ?.querySelector(`[data-deck-card="${CSS.escape(fresh.cardId)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [fresh]);

  return (
    <div
      className={`${handles.deckBuilderBox}${
        over ? ` ${handles.deckBuilderBox}--over` : ''
      }`}
    >
      <div className={handles.deckBuilderPlate}>
        <h2 className={handles.deckBuilderPlateTitle}>Seu baralho</h2>
        <p className={handles.deckBuilderCount}>
          {size} <small>de {DECK_RULES.size}</small>
        </p>
      </div>

      <div ref={trayRef} className={handles.deckBuilderTray} tabIndex={-1}>
        {!rows.length && (
          <p className={handles.deckBuilderEmpty}>
            A caixa está vazia. Clique numa carta do fichário ou arraste até
            aqui.
          </p>
        )}
        {rows.map(({ card, count }, index) => {
          const cost = costOf(card);
          const first = !index || costOf(rows[index - 1].card) !== cost;
          const isFresh = fresh?.cardId === card.id;
          const full = count >= copyLimit(collection, CARDS, card.id);
          const stack = Math.min(count, 3);
          return (
            <Fragment key={card.id}>
              {first && (
                <p className={handles.deckBuilderDivider}>
                  {card.type === 'resource' ? (
                    'Mana'
                  ) : (
                    <>
                      <ManaGemIcon className={handles.deckBuilderDividerGem} />
                      {cost}
                    </>
                  )}
                </p>
              )}
              <div
                className={[
                  handles.deckBuilderRow,
                  `${handles.deckBuilderRow}--${card.type}`,
                  `${handles.deckBuilderRow}--stack${stack}`,
                  // Alternating names replay the drop without remounting.
                  isFresh &&
                    `${handles.deckBuilderRow}--${
                      fresh.nonce % 2 ? 'fresh' : 'refresh'
                    }`,
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-deck-card={card.id}
              >
                <button
                  type="button"
                  className={handles.deckBuilderRowName}
                  aria-label={`${card.name}, ${count} ${
                    count === 1 ? 'cópia' : 'cópias'
                  }. Ver no fichário`}
                  data-card-id={card.id}
                  data-deck-handle="box"
                  onClick={() => onSee(card)}
                >
                  {card.name}
                </button>
                <button
                  type="button"
                  className={handles.deckBuilderRowStep}
                  aria-label={`Tirar uma cópia de ${card.name}`}
                  onClick={() => {
                    // The row is about to leave: keep the focus in the box.
                    if (count === 1) trayRef.current?.focus();
                    onRemove(card.id);
                  }}
                >
                  −
                </button>
                <b className={handles.deckBuilderRowCount}>{count}</b>
                <button
                  type="button"
                  className={handles.deckBuilderRowStep}
                  aria-label={`Pôr uma cópia de ${card.name}`}
                  aria-disabled={full}
                  onClick={() => onAdd(card.id)}
                >
                  +
                </button>
              </div>
            </Fragment>
          );
        })}
      </div>

      <p
        className={`${handles.deckBuilderStatus}${
          size > DECK_RULES.size ? ` ${handles.deckBuilderStatus}--bad` : ''
        }`}
        role="status"
      >
        {sizeMessage(size) ?? 'A caixa fecha certinho.'}
      </p>
    </div>
  );
};

export default DeckBox;
