'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type ISpell from '@/db/spells/spell.d';
import {
  circleLabel,
  circleTitle,
  spellSchoolKey,
  spellSchools,
} from '@/db/l10n/spells';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  ArrowLeftIcon,
  AstrolabeIcon,
  PencilIcon,
  SpellSchoolIcon,
} from '../Icons';
import { spellSheet } from '@/lib/spellSheet';
import GameText from '../GameText';
import SpellDetailHandles from './handles';
import '@/styles/components/spellDetail.scss';

interface IProps {
  spell: ISpell;
  /** Nome de cada classe pelo id, para os chips. `null` até carregar. */
  classNames: Record<string, string> | null;
  canEdit: boolean;
  compact?: boolean;
  /**
   * Aberta por cima de outro modal (as listas da classe), e não do grimório:
   * sobe acima da camada dos modais.
   */
  overlay?: boolean;
  /** O rótulo do voltar; o padrão é voltar ao grimório. */
  backLabel?: string;
  onClose: () => void;
  onEdit: (spell: ISpell) => void;
  /** Ação extra na barra (preparar a magia, no seletor da ficha). */
  action?: ReactNode;
}

/**
 * A magia aberta por cima do grimório, em tela cheia: arte, título, ficha e
 * descrição. O overlay, o scroll lock e o Esc são do `SpellGrid`.
 */
const SpellDetail = ({
  spell,
  classNames,
  canEdit,
  compact = false,
  overlay = false,
  backLabel = 'Grimório',
  onClose,
  onEdit,
  action,
}: IProps) => {
  const handles = useCssHandles(SpellDetailHandles);
  const backRef = useRef<HTMLButtonElement>(null);
  const schools = spellSchools(spell);
  const school = spellSchoolKey(schools[0]);

  useEffect(() => {
    backRef.current?.focus({ preventScroll: true });
  }, []);

  const { quad, fields, linked, loose, source } = spellSheet(spell, classNames);
  const hasSheet =
    quad.length > 0 ||
    fields.length > 0 ||
    linked.length > 0 ||
    loose.length > 0 ||
    !!source;

  const root = `${handles.spellDetail} ${applyModifiers(handles.spellDetail, school)}${
    compact ? ` ${applyModifiers(handles.spellDetail, 'compact')}` : ''
  }${overlay ? ` ${applyModifiers(handles.spellDetail, 'overlay')}` : ''}`;

  return (
    <div
      className={root}
      role="dialog"
      aria-modal="true"
      aria-label={spell.name}
    >
      <div className={handles.spellDetailBar}>
        <button
          ref={backRef}
          type="button"
          className={handles.spellDetailBack}
          onClick={onClose}
        >
          <ArrowLeftIcon />
          {backLabel}
        </button>
        {action}
        {canEdit && (
          <button
            type="button"
            className={handles.spellDetailEdit}
            onClick={() => onEdit(spell)}
          >
            <PencilIcon />
            Editar
          </button>
        )}
      </div>

      {spell.image ? (
        <div className={handles.spellDetailHero}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={handles.spellDetailHeroImage}
            src={spell.image}
            alt=""
          />
        </div>
      ) : (
        <div
          className={`${handles.spellDetailHero} ${applyModifiers(
            handles.spellDetailHero,
            'empty'
          )}`}
          aria-hidden="true"
        >
          <AstrolabeIcon className={handles.spellDetailRing} />
          <SpellSchoolIcon
            school={school}
            className={handles.spellDetailGlyph}
          />
        </div>
      )}

      <div className={handles.spellDetailMain}>
        <div className={handles.spellDetailTitleBlock}>
          <div className={handles.spellDetailSeal} aria-hidden="true">
            <b className={handles.spellDetailSealNumber}>
              {circleLabel(spell.circle)}
            </b>
            <small className={handles.spellDetailSealLabel}>
              {spell.circle === 0 ? 'truque' : 'círculo'}
            </small>
          </div>
          <div className={handles.spellDetailTitleText}>
            <h1 className={handles.spellDetailName}>{spell.name}</h1>
            <div className={handles.spellDetailSchool}>
              <SpellSchoolIcon
                school={school}
                className={handles.spellDetailSchoolGlyph}
              />
              <span className={handles.spellDetailSchoolText}>
                {schools.join(', ') || 'Escola não informada'}
              </span>
              <span aria-hidden="true">·</span>
              {circleTitle(spell.circle)}
            </div>
            {spell.summary && (
              <p className={handles.spellDetailSummary}>{spell.summary}</p>
            )}
          </div>
        </div>

        <div
          className={`${handles.spellDetailBody}${
            hasSheet
              ? ''
              : ` ${applyModifiers(handles.spellDetailBody, 'solo')}`
          }`}
        >
          {hasSheet && (
            <aside
              className={handles.spellDetailSheet}
              aria-label="Ficha da magia"
            >
              {quad.length > 0 && (
                <div className={handles.spellDetailQuad}>
                  {quad.map((field) => (
                    <div
                      key={field.label}
                      className={handles.spellDetailQuadCell}
                    >
                      <span className={handles.spellDetailLabel}>
                        {field.label}
                      </span>
                      <span className={handles.spellDetailValue}>
                        {field.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {fields.length > 0 && (
                <dl className={handles.spellDetailFields}>
                  {fields.map((field) => (
                    <div key={field.label} className={handles.spellDetailField}>
                      <dt className={handles.spellDetailFieldTerm}>
                        {field.label}
                      </dt>
                      <dd className={handles.spellDetailFieldValue}>
                        {field.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              {(linked.length > 0 || loose.length > 0) && (
                <div>
                  <p className={handles.spellDetailClassesHead}>
                    Classes que conhecem
                  </p>
                  <ul className={handles.spellDetailChips}>
                    {linked.map((name) => (
                      <li key={name} className={handles.spellDetailChip}>
                        {name}
                      </li>
                    ))}
                    {loose.map((name) => (
                      <li
                        key={name}
                        className={`${handles.spellDetailChip} ${applyModifiers(
                          handles.spellDetailChip,
                          'loose'
                        )}`}
                        title="Texto do fórum, sem classe vinculada"
                      >
                        {name}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {source && (
                <p className={handles.spellDetailSource}>
                  Fonte:{' '}
                  <a
                    className={handles.spellDetailSourceLink}
                    href={source}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    tópico no fórum ↗
                  </a>
                  {spell.importedAt && (
                    <>
                      <br />
                      Importada em{' '}
                      {new Date(spell.importedAt).toLocaleDateString('pt-BR', {
                        timeZone: 'America/Sao_Paulo',
                      })}
                    </>
                  )}
                </p>
              )}
            </aside>
          )}

          <div className={handles.spellDetailDescription}>
            {spell.description?.trim() ? (
              <GameText text={spell.description} />
            ) : (
              <p className={handles.spellDetailEmpty}>
                Sem descrição.
                {canEdit && ' Use “Editar” para escrever uma.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SpellDetail;
