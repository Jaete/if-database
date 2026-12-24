'use client';

import { useState } from 'react';
import { stableOrder, type IPlace } from '../layout';
import CardSprite, { type ISpriteState } from './CardSprite';

interface IProps {
  places: IPlace[];
  stateOf: (place: IPlace) => ISpriteState;
}

/** One element per card for the whole match, so zone changes are animated. */
const CardLayer = ({ places, stateOf }: IProps) => {
  const [order, setOrder] = useState<string[]>([]);
  const byKey = new Map(places.map((place) => [place.key, place]));
  const next = stableOrder(order, [...byKey.keys()]);
  // Adjusted during render, so no frame is painted in the old order.
  if (next.length !== order.length || next.some((key, i) => key !== order[i])) {
    setOrder(next);
  }

  return (
    <>
      {next.map((key) => {
        const place = byKey.get(key)!;
        return <CardSprite key={key} place={place} state={stateOf(place)} />;
      })}
    </>
  );
};

export default CardLayer;
