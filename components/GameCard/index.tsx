'use client';

import type { HTMLAttributes, KeyboardEvent, Ref } from 'react';
import Image from 'next/image';
import type { ICardDef, TCardPool } from '@/lib/cardGame/types';
import type { ICreatureStats } from '@/lib/cardGame/stats';
import type { TCardArtMap } from '@/lib/cardArt';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import { KEYWORD_LABELS } from '@/lib/cardGame/logText';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useCardArt } from './useCardArt';
import {
  BlotIcon,
  BloodDropIcon,
  CardBackIcon,
  HourglassIcon,
  ManaGemIcon,
  PawIcon,
  SwordIcon,
} from '../Icons';
import { describeRules, TYPE_LABELS } from './cardText';
import GameCardHandles from './handles';
import '@/styles/components/gameCard.scss';

/** Past these the name no longer fits its plate at the regular size. */
const LONG_NAME = 18;
const LONG_WORD = 11;

const isLongName = (name: string) =>
  name.length > LONG_NAME ||
  name.split(/[\s-]/).some((word) => word.length > LONG_WORD);

/** Ring around the card; the table decides which one applies. */
export type TGameCardHighlight =
  | 'playable'
  | 'ready'
  | 'attacking'
  | 'selected'
  | 'target';

const HIGHLIGHT_LABELS: Record<TGameCardHighlight, string> = {
  playable: 'pode ser jogada',
  ready: 'pode agir',
  attacking: 'atacando',
  selected: 'escolhida',
  target: 'alvo possível',
};

interface IProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  ref?: Ref<HTMLDivElement>;
  /** Omit for a card whose identity is hidden: only the back is drawn. */
  card?: ICardDef;
  artMap?: TCardArtMap;
  /** Pool used to name the tokens in the rules text. */
  cards?: TCardPool;
  /** `table` keeps only art, name and stats; `mini` adds cost and type. */
  variant?: 'full' | 'table' | 'mini';
  /** Monster family, printed after the type. */
  family?: string;
  faceDown?: boolean;
  /** Current values from `getStats`; printed values when absent. */
  stats?: ICreatureStats;
  highlight?: TGameCardHighlight;
  /** Cannot be played right now. */
  dimmed?: boolean;
  tapped?: boolean;
  /** Summoning sickness (already discounting haste). */
  sick?: boolean;
  /** Just took damage: shakes while true. */
  hurt?: boolean;
  /** Dying: burns while true. */
  burning?: boolean;
  /** Focusable button; Enter and Space fire `onClick`. */
  interactive?: boolean;
}

const GameCard = ({
  card,
  artMap,
  cards = CARDS,
  variant = 'full',
  family,
  faceDown = false,
  stats,
  highlight,
  dimmed = false,
  tapped = false,
  sick = false,
  hurt = false,
  burning = false,
  interactive = false,
  className,
  onKeyDown,
  ...rest
}: IProps) => {
  const handles = useCssHandles(GameCardHandles);
  const art = useCardArt(card, artMap);

  const hidden = faceDown || !card;
  const isFull = variant === 'full';
  const isMini = variant === 'mini';
  const isCreature = card?.type === 'creature';
  const attack = stats?.attack ?? card?.attack ?? 0;
  const health = Math.max(0, stats?.remaining ?? card?.health ?? 0);
  const damage = stats ? stats.health - stats.remaining : 0;
  const keywords = stats?.keywords ?? card?.keywords ?? [];
  const keywordText = keywords.map((k) => KEYWORD_LABELS[k]).join(', ');
  const rules = card ? describeRules(card, cards) : [];
  const cost = Object.values(card?.cost ?? {}).reduce(
    (total, amount) => total + (amount ?? 0),
    0
  );
  const hasCost = !!card && card.type !== 'resource' && !card.token;

  const label = hidden
    ? 'Carta virada'
    : [
        card.name,
        TYPE_LABELS[card.type],
        hasCost && `custo ${cost}`,
        isCreature && `ataque ${attack}, vida ${health}`,
        keywordText,
        ...rules,
        tapped && 'virada',
        sick && 'recém-chegada',
        highlight && HIGHLIGHT_LABELS[highlight],
        dimmed && 'indisponível',
      ]
        .filter(Boolean)
        .join(', ');

  const modifiers = [
    // `mini` is the table face with a few extras.
    isMini && 'table',
    variant,
    hidden && 'faceDown',
    highlight,
    dimmed && 'dimmed',
    tapped && 'tapped',
    sick && 'sick',
    hurt && 'hurt',
    burning && 'burning',
    interactive && 'interactive',
  ]
    .filter((modifier): modifier is string => !!modifier)
    .map((modifier) => applyModifiers(handles.gameCard, modifier));

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (!interactive || event.defaultPrevented) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.currentTarget.click();
  };

  // A buffed or weakened number is tinted against the printed one.
  const statClass = (current: number, printed: number) => {
    if (current > printed) {
      return `${handles.gameCardStat} ${handles.gameCardStat}--raised`;
    }
    if (current < printed) {
      return `${handles.gameCardStat} ${handles.gameCardStat}--lowered`;
    }
    return handles.gameCardStat;
  };

  return (
    <div
      role={interactive ? 'button' : 'img'}
      tabIndex={interactive ? 0 : undefined}
      aria-label={label}
      aria-disabled={interactive && dimmed ? true : undefined}
      {...rest}
      className={[handles.gameCard, ...modifiers, className]
        .filter(Boolean)
        .join(' ')}
      onKeyDown={handleKeyDown}
    >
      <div className={handles.gameCardBody} aria-hidden="true">
        {card && (
          <div className={handles.gameCardFace}>
            <div className={handles.gameCardArt}>
              {art.src ? (
                <Image
                  src={art.src}
                  alt=""
                  fill
                  sizes="240px"
                  draggable={false}
                  className={handles.gameCardImage}
                  onError={art.onError}
                />
              ) : (
                <span className={handles.gameCardGlyph}>
                  {art.glyph ?? <PawIcon />}
                </span>
              )}
            </div>
            {(isFull || isMini) && hasCost && (
              <span className={handles.gameCardCost}>
                <ManaGemIcon className={handles.gameCardCostGem} />
                {cost}
              </span>
            )}
            <span
              className={`${handles.gameCardName}${
                isLongName(card.name)
                  ? ` ${applyModifiers(handles.gameCardName, 'long')}`
                  : ''
              }`}
            >
              {card.name}
            </span>
            {isFull && (
              <>
                <span className={handles.gameCardType}>
                  {TYPE_LABELS[card.type]}
                  {family ? ` · ${family}` : ''}
                  {card.token ? ' · Ficha' : ''}
                </span>
                <div className={handles.gameCardText}>
                  {keywordText && (
                    <span className={handles.gameCardRule}>
                      <strong>{keywordText}</strong>
                    </span>
                  )}
                  {rules.map((rule) => (
                    <span key={rule} className={handles.gameCardRule}>
                      {rule}
                    </span>
                  ))}
                  {!keywordText && !rules.length && card.flavor && (
                    <span className={handles.gameCardFlavor}>
                      {card.flavor}
                    </span>
                  )}
                </div>
              </>
            )}
            {isMini && !isCreature && (
              <span className={handles.gameCardType}>
                {TYPE_LABELS[card.type]}
              </span>
            )}
            {isCreature && (
              <div className={handles.gameCardStats}>
                <span className={statClass(attack, card.attack ?? 0)}>
                  <SwordIcon className={handles.gameCardStatIcon} />
                  {attack}
                </span>
                <span className={handles.gameCardOrnament}>◆</span>
                <span className={statClass(health, card.health ?? 0)}>
                  <BloodDropIcon className={handles.gameCardStatIcon} />
                  {health}
                </span>
              </div>
            )}
          </div>
        )}
        <div className={handles.gameCardBack}>
          <CardBackIcon className={handles.gameCardBackArt} />
        </div>
        {!hidden && sick && (
          <HourglassIcon className={handles.gameCardSickToken} />
        )}
        {!hidden && damage > 0 && (
          <span className={handles.gameCardWound}>
            <BlotIcon className={handles.gameCardWoundBlot} />
            {damage}
          </span>
        )}
      </div>
    </div>
  );
};

export default GameCard;
