'use client';

import type { IMedalView } from '@/lib/medal';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IMedalDraft } from '../useMedalsManager';
import MedalBadge from '../../MedalBadge';
import MedalPreviewHandles from './handles';

interface IProps {
  draft: IMedalDraft;
  others: IMedalView[];
}

/** How the medal shows on the forum profile, between two others. */
const MedalPreview = ({ draft, others }: IProps) => {
  const handles = useCssHandles(MedalPreviewHandles);
  return (
    <aside className={handles.medalPreview}>
      <h2 className={handles.medalPreviewTitle}>Como aparece no perfil</h2>
      <div className={handles.medalPreviewCard}>
        <p className={handles.medalPreviewHead}>
          Medalhas <b>3</b>
        </p>
        <ul className={handles.medalPreviewList}>
          <li>
            <MedalBadge icon={others[0]?.icon} />
          </li>
          <li className={handles.medalPreviewFocus}>
            <MedalBadge icon={draft.icon} />
          </li>
          <li>
            <MedalBadge icon={others[1]?.icon} />
          </li>
        </ul>
        <p className={handles.medalPreviewTip}>
          <b>{draft.title || 'Título da medalha'}</b>
          {draft.description || 'A descrição aparece aqui.'}
        </p>
      </div>
      <p className={handles.medalPreviewNote}>
        Tamanho real no fórum. As outras medalhas são só para comparar.
      </p>
    </aside>
  );
};

export default MedalPreview;
