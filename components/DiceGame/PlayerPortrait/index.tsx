'use client';

import { useState } from 'react';
import Image from 'next/image';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { DiceHoodedPortraitIcon, PortraitPlaceholderIcon } from '../../Icons';
import PlayerPortraitHandles from './handles';

interface IProps {
  seat: 'you' | 'opp';
  name: string;
  image?: string;
  /** Lit when it has the turn, dimmed when the other has it. */
  state: 'on' | 'off' | 'idle';
  leaning?: boolean;
  /** The opponent squints after a bust. */
  hurt?: boolean;
}

const PlayerPortrait = (props: IProps) => {
  const { seat, name, image, state, leaning, hurt } = props;
  const handles = useCssHandles(PlayerPortraitHandles);
  const [failed, setFailed] = useState<string | null>(null);
  const block = handles.dicePortrait;
  const classes = [
    block,
    applyModifiers(block, seat),
    applyModifiers(block, state),
    leaning && applyModifiers(block, 'lean'),
    hurt && applyModifiers(block, 'hurt'),
  ];

  return (
    <figure className={classes.filter(Boolean).join(' ')}>
      <div className={handles.dicePortraitFrame}>
        <div className={handles.dicePortraitArt}>
          {seat === 'opp' ? (
            <DiceHoodedPortraitIcon
              role="img"
              aria-hidden={false}
              aria-label="Retrato do Encapuzado"
            />
          ) : image && failed !== image ? (
            <Image
              className={handles.dicePortraitImage}
              src={image}
              alt={`Retrato de ${name}`}
              fill
              sizes="200px"
              // The forum hosts its own images; skip the optimizer round-trip.
              unoptimized
              draggable={false}
              onError={() => setFailed(image)}
            />
          ) : (
            <PortraitPlaceholderIcon
              className={handles.dicePortraitNone}
              role="img"
              aria-hidden={false}
              aria-label={`Retrato de ${name} (sem imagem)`}
            />
          )}
        </div>
      </div>
      <figcaption className={handles.dicePortraitName}>{name}</figcaption>
    </figure>
  );
};

export default PlayerPortrait;
