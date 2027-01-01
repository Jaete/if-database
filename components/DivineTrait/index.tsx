'use client';

import type { IDivineTrait } from '@/db/deities/deity';
import { useCssHandles } from '@/hooks/useCssHandles';
import GameText from '../GameText';
import DivineTraitHandles from './handles';
import '@/styles/components/divineTrait.scss';

interface IProps {
  trait: IDivineTrait;
}

/** A deity's trait on a devotee's sheet: text only, nothing is applied. */
const DivineTrait = ({ trait }: IProps) => {
  const handles = useCssHandles(DivineTraitHandles);

  return (
    <div className={handles.divineTrait}>
      <div className={handles.divineTraitHead}>
        <span className={handles.divineTraitLabel}>Traço Divino</span>
        <strong className={handles.divineTraitName}>{trait.name}</strong>
        {trait.needsReview && (
          <span className={handles.divineTraitTag}>A revisar no 2.0</span>
        )}
      </div>
      <GameText text={trait.text} />
      {trait.effect && (
        <>
          <span className={handles.divineTraitLabel}>Efeito</span>
          <GameText text={trait.effect} />
        </>
      )}
    </div>
  );
};

export default DivineTrait;
