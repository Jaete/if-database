'use client';

import {
  useEffect,
  useState,
  type ComponentProps,
  type CSSProperties,
} from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import GameCard from '../../../GameCard';
import type { IPlace } from '../../layout';
import CardLayerHandles from './handles';

export interface ISpriteState extends Omit<
  ComponentProps<typeof GameCard>,
  'ref' | 'style' | 'className' | 'faceDown'
> {
  /** Following the pointer, in table coordinates. */
  dragAt?: [number, number] | null;
  /** Lunging toward what it is hitting. */
  strikeAt?: [number, number] | null;
}

interface IProps {
  place: IPlace;
  state: ISpriteState;
}

const CardSprite = ({ place, state }: IProps) => {
  const handles = useCssHandles(CardLayerHandles);
  const [entered, setEntered] = useState(false);
  const { dragAt, strikeAt, ...card } = state;

  // Painted once where it comes from, then moved, so CSS can animate the trip.
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setEntered(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  let { x, y, r, s, z } = place;
  if (!entered) ({ x, y, s } = place.from);
  if (strikeAt) {
    r = (strikeAt[0] - x) * 0.02;
    x += (strikeAt[0] - x) * 0.72;
    y += (strikeAt[1] - y) * 0.72;
    s = 0.8;
    z = 290;
  }
  if (dragAt) {
    [x, y] = dragAt;
    r = 0;
    s = 1.05;
    z = 305;
  }

  const className = [
    handles.cardGameCard,
    applyModifiers(handles.cardGameCard, place.zone),
    dragAt && applyModifiers(handles.cardGameCard, 'drag'),
    strikeAt && applyModifiers(handles.cardGameCard, 'strike'),
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <GameCard
      {...card}
      faceDown={!entered || place.zone === 'rivalHand'}
      className={className}
      data-card={place.key}
      data-zone={place.zone}
      data-owner={place.owner}
      style={
        {
          transform: `translate(${x}px, ${y}px) rotate(${r}deg) scale(${s})`,
          zIndex: z,
          '--card-unrotate': `${-r}deg`,
        } as CSSProperties
      }
    />
  );
};

export default CardSprite;
