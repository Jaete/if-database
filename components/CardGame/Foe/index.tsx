'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AleMugIcon, HoodedFigureIcon } from '../../Icons';
import FoeHandles from './handles';

interface IProps {
  /** Leaning in: his turn, or gloating. */
  lean?: boolean;
  /** Just lost life. */
  hurt?: boolean;
}

const Foe = ({ lean = false, hurt = false }: IProps) => {
  const handles = useCssHandles(FoeHandles);
  const classes = [
    handles.cardGameFoe,
    lean && applyModifiers(handles.cardGameFoe, 'lean'),
    hurt && applyModifiers(handles.cardGameFoe, 'hurt'),
  ];

  return (
    <>
      <div className={classes.filter(Boolean).join(' ')} aria-hidden="true">
        <HoodedFigureIcon className={handles.cardGameFoeArt} />
      </div>
      <AleMugIcon className={handles.cardGameMug} />
    </>
  );
};

export default Foe;
