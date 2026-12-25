'use client';

import { useState } from 'react';
import Image from 'next/image';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { PortraitPlaceholderIcon } from '../../Icons';
import PlayerPortraitHandles from './handles';

interface IProps {
  name: string;
  image?: string;
  /** Lit when it has the turn, dimmed when the other has it. */
  state: 'on' | 'off' | 'idle';
}

/** The player's framed portrait, at their side of the table. */
const PlayerPortrait = (props: IProps) => {
  const { name, image, state } = props;
  const handles = useCssHandles(PlayerPortraitHandles);
  const [failed, setFailed] = useState<string | null>(null);
  const block = handles.dicePortrait;

  return (
    <figure className={`${block} ${applyModifiers(block, state)}`}>
      <div className={handles.dicePortraitFrame}>
        <div className={handles.dicePortraitArt}>
          {image && failed !== image ? (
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
