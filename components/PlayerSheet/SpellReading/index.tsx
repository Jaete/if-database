'use client';

import type { ReactNode } from 'react';
import type { IPlayerSpell } from '@/db/citizens/citizen';
import { useCssHandles } from '@/hooks/useCssHandles';
import { SPELL_FIELDS, spellSchoolText } from '@/db/l10n/spells';
import { circleName } from '@/lib/classRules/casting';
import GameText from '../../GameText';
import { CloseIcon, LockIcon } from '../../Icons';
import { costText } from '../kitSpellsModel';
import KitSpellsHandles from '../kitSpellsHandles';

interface IProps {
  spell: IPlayerSpell;
  circle: number;
  onClose: () => void;
  /** Who authorizes it beyond the class list. */
  origins?: string[];
  /** Why it is outside the rules. */
  why?: string;
  /** Actions under the text (learn, add). */
  children?: ReactNode;
}

/** The open spell, beside the list (in its place when narrow). */
const Reading = ({
  spell,
  circle,
  onClose,
  origins = [],
  why,
  children,
}: IProps) => {
  const handles = useCssHandles(KitSpellsHandles);
  // A grimoire spell lists `schools`; the sheet field is `school`.
  const fields = {
    ...spell,
    school: spellSchoolText(spell) || undefined,
  };
  return (
    <article
      className={handles.ksDetail}
      aria-label={`Leitura: ${spell.name}`}
      // The embed bridge: with the reading open, Escape stays here.
      data-inner-open
    >
      <button
        type="button"
        className={handles.ksClose}
        onClick={onClose}
        aria-label="Fechar leitura"
      >
        <CloseIcon />
      </button>
      <span className={handles.ksKind}>
        {circleName(circle)}
        {spell.protection ? ' · Proteção' : ''}
        {origins.map((origin) => ` · ${origin}`)}
      </span>
      <h3 className={handles.ksDetailTitle}>{spell.name}</h3>
      {why && (
        <p className={handles.ksWhy}>
          <LockIcon />
          <span>{why}</span>
        </p>
      )}
      <dl className={handles.ksFacts}>
        <div>
          <dt>Custo</dt>
          <dd>{costText(spell.mpCost)}</dd>
        </div>
        {SPELL_FIELDS.filter((f) => fields[f.name]).map((f) => (
          <div key={f.name}>
            <dt>{f.label}</dt>
            <dd>{String(fields[f.name])}</dd>
          </div>
        ))}
      </dl>
      <div className={handles.ksBody}>
        {spell.description?.trim() ? (
          <GameText text={spell.description} />
        ) : (
          'Sem descrição.'
        )}
      </div>
      {children}
    </article>
  );
};

export default Reading;
