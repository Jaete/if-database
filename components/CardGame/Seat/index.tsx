'use client';

import type { IPlayerView } from '@/lib/cardGame/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  CandleFlameIcon,
  CandleStandIcon,
  CardBackIcon,
  ManaGemIcon,
  SmokeWispIcon,
} from '../../Icons';
import SeatHandles from './handles';

interface IProps {
  side: 'you' | 'rival';
  player: IPlayerView;
  /** Changes on every hit, so the flame gutters again. */
  hitId?: number;
  /** The candle can be chosen as a target. */
  targetable: boolean;
  onTarget: () => void;
  onOpenGrave: () => void;
}

const Seat = ({
  side,
  player,
  hitId,
  targetable,
  onTarget,
  onOpenGrave,
}: IProps) => {
  const handles = useCssHandles(SeatHandles);
  const you = side === 'you';
  const bySide = (handle: string) => `${handle} ${handle}--${side}`;
  const life = Math.max(0, player.life);
  const lit = player.resources.filter((resource) => !resource.tapped).length;
  const layers = Math.ceil(player.deckCount / 3);
  const candleName = `Vela ${you ? 'sua' : 'do Encapuzado'}: ${life} de vida`;

  const candleClasses = [
    bySide(handles.cardGameCandle),
    life <= 0 && applyModifiers(handles.cardGameCandle, 'out'),
    targetable && applyModifiers(handles.cardGameCandle, 'target'),
    hitId && applyModifiers(handles.cardGameCandle, 'hit'),
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <button
        type="button"
        className={candleClasses}
        aria-label={
          targetable ? `${candleName}. Escolher como alvo` : candleName
        }
        aria-disabled={!targetable}
        tabIndex={targetable ? 0 : -1}
        onClick={targetable ? onTarget : undefined}
      >
        <CandleStandIcon className={handles.cardGameCandleStand} />
        <span
          className={handles.cardGameCandleWax}
          style={{ height: 16 + Math.min(life, 20) * 6.2 }}
        >
          <CandleFlameIcon
            key={hitId ?? 0}
            className={handles.cardGameCandleFlame}
          />
          <SmokeWispIcon className={handles.cardGameCandleSmoke} />
        </span>
        <span className={handles.cardGameCandlePlate}>{life}</span>
      </button>

      <div className={bySide(handles.cardGameDeck)}>
        {layers ? (
          Array.from({ length: layers }, (_, i) => (
            <span
              key={i}
              className={handles.cardGameDeckLayer}
              style={{ transform: `translate(${i * -0.8}px, ${i * -2}px)` }}
            >
              {i === layers - 1 && (
                <CardBackIcon className={handles.cardGameDeckBack} />
              )}
            </span>
          ))
        ) : (
          <span className={handles.cardGameDishLabel}>Vazio</span>
        )}
        <span className={handles.cardGameDeckTag}>
          {player.deckCount} cartas
        </span>
      </div>

      <button
        type="button"
        className={bySide(handles.cardGameDish)}
        aria-label={`${you ? 'Seu descarte' : 'Descarte do Encapuzado'}: ${
          player.graveyard.length
        } cartas`}
        onClick={onOpenGrave}
      >
        <span className={handles.cardGameDishLabel}>Descarte</span>
      </button>

      <div
        className={bySide(handles.cardGameTray)}
        role="img"
        aria-label={`${you ? 'Seus cristais' : 'Cristais do Encapuzado'}: ${lit} de ${
          player.resources.length
        } acesos`}
      >
        {player.resources.map((resource, i) => (
          // The tray fills in order; the lit ones come first.
          <ManaGemIcon
            key={resource.iid}
            className={`${handles.cardGameGem}${
              i >= lit ? ` ${applyModifiers(handles.cardGameGem, 'off')}` : ''
            }`}
          />
        ))}
      </div>

      {you && (
        <>
          <div className={handles.cardGameEngraving}>
            {lit} de {player.resources.length} cristais
          </div>
          <div
            className={`${handles.cardGameDish} ${handles.cardGameDish}--source`}
          >
            <span className={handles.cardGameDishLabel}>
              Veios
              <br />
              de mana
            </span>
          </div>
        </>
      )}
    </>
  );
};

export default Seat;
