'use client';

import { useState } from 'react';
import Image from 'next/image';
import { HOODED } from '@/lib/diceGame/opponents';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import RivalBustHandles from './handles';

interface IProps {
  name: string;
  /** Painting of them at their table; the hooded shape stands in without one. */
  art?: string;
  /** Spoken description of the painting. */
  label: string;
  /** Lit when it has the turn, dimmed when the other has it. */
  state: 'on' | 'off' | 'idle';
  /** Flinches after a bust. */
  hurt?: boolean;
}

/** Who sits across the table: the top of their painting, and a name plate. */
const RivalBust = (props: IProps) => {
  const { name, art, label, state, hurt } = props;
  const handles = useCssHandles(RivalBustHandles);
  const [broken, setBroken] = useState<string | null>(null);
  const painted = art && art !== broken ? art : undefined;
  const block = handles.diceRival;
  const classes = [
    block,
    applyModifiers(block, state),
    hurt && applyModifiers(block, 'hurt'),
  ];

  return (
    <figure className={classes.filter(Boolean).join(' ')}>
      <div className={handles.diceRivalDusk} aria-hidden="true" />
      <div className={handles.diceRivalWindow} data-slot="window">
        <Image
          src={painted ?? HOODED.art!}
          alt={label}
          width={1008}
          height={1536}
          unoptimized
          loading="eager"
          draggable={false}
          className={`${handles.diceRivalArt}${painted ? '' : ` ${applyModifiers(handles.diceRivalArt, 'shape')}`}`}
          onError={() => art && setBroken(art)}
        />
      </div>
      <figcaption className={handles.diceRivalName}>{name}</figcaption>
    </figure>
  );
};

export default RivalBust;
