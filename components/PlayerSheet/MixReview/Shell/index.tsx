'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import HeritageTag from '@/components/HeritageTag';
import { ArrowLeftIcon } from '../../../Icons';
import CatalogLayerHandles from '../../CatalogLayer/handles';
import { useLayerFrame } from '../../CatalogLayer/useLayerFrame';
import ChoiceBarHandles from '../../ChoiceBar/handles';
import { useEditing } from '../../EditingContext';
import { useMixSession } from '../../MixSessionContext';
import MixReviewHandles from '../handles';
import '@/styles/components/sheetCodex.scss';
import '@/styles/components/levelUp.scss';
import '@/styles/components/mixReview.scss';

interface IProps {
  /** Escape and "Voltar à ficha". */
  onBack: () => void;
  children: ReactNode;
}

/** The full layer of the review: the bar and whatever is under it. */
const Shell = ({ onBack, children }: IProps) => {
  const layer = useCssHandles(CatalogLayerHandles);
  const bar = useCssHandles(ChoiceBarHandles);
  const handles = useCssHandles(MixReviewHandles);
  const { value } = useEditing();
  const { status } = useMixSession().saved;
  const rootRef = useLayerFrame(onBack);
  const labelId = useId();
  const approved = !status || status === 'approved';

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={`${layer.sheetCodex} ${handles.mixRev}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      data-inner-open
    >
      <header className={bar.sheetCodexBar}>
        <button type="button" className={bar.sheetCodexBack} onClick={onBack}>
          <ArrowLeftIcon />
          <span>Voltar à ficha</span>
        </button>
        <p id={labelId} className={handles.mixRevWho}>
          <b>Revisar mestiçagem</b>
          Ficha de {String(value('name') || 'o personagem')}
        </p>
        <span className={handles.mixRevStatus}>
          <HeritageTag tone="accent">
            {approved ? 'Ficha aprovada' : 'Aguardando aprovação'}
          </HeritageTag>
        </span>
      </header>
      {children}
    </div>
  );
};

export default Shell;
