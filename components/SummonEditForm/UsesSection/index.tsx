'use client';

import { useId } from 'react';
import type { ISummon, TUse } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { USE_LABELS, usesOf } from '@/lib/summon/uses';
import InlineNotice from '../../InlineNotice';
import { useFieldError } from '../formContext';
import UsesSectionHandles from './handles';

interface IProps {
  draft: ISummon;
  /** The species as it was opened; absent for a new one. */
  saved?: ISummon;
  onToggle: (use: TUse, on: boolean) => void;
}

const USES: [TUse, string][] = [
  ['summon', 'Aparece em Invocações'],
  ['animal', 'Aparece em Animais e Companheiros'],
];

const UsesSection = ({ draft, saved, onToggle }: IProps) => {
  const handles = useCssHandles(UsesSectionHandles);
  const id = useId();
  const error = useFieldError('categories');
  const current = usesOf(draft);
  const leaving = saved
    ? usesOf(saved).filter((use) => !current.includes(use))
    : [];

  return (
    <div className={handles.smfUses} data-path="categories">
      <div
        className={handles.smfUsesCards}
        role="group"
        aria-label="Usos da espécie"
      >
        {USES.map(([use, hint]) => (
          <label key={use} className={handles.smfUsesCard}>
            <input
              type="checkbox"
              checked={current.includes(use)}
              aria-describedby={`${id}-${use}`}
              onChange={(e) => onToggle(use, e.target.checked)}
            />
            <span>
              {USE_LABELS[use]}
              <small id={`${id}-${use}`}>{hint}</small>
            </span>
          </label>
        ))}
      </div>
      {error && <InlineNotice tone="error">{error}</InlineNotice>}
      {leaving.map((use) => (
        <InlineNotice key={use} tone="info">
          Ao salvar, {draft.name || 'a espécie'} sai de {USE_LABELS[use]}. Os
          dados desse uso ficam guardados, caso você volte atrás.
        </InlineNotice>
      ))}
      <p className={handles.smfUsesHint}>
        É um cadastro só. Com os dois usos marcados, aparece no topo a escolha
        do que você está editando.
      </p>
    </div>
  );
};

export default UsesSection;
