'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { sheetSounds } from '@/lib/sheetSounds';
import LevelUpChoice from '../../LevelUpChoice';
import LevelUpDetail from '../../LevelUpDetail';
import LevelUpPill from '../../LevelUpPill';
import LevelUpViewHandles from '../handles';
import type { IStepProps } from '../types';

interface IProps extends IStepProps {
  /** `IPlanGrant.id` da concessão deste passo. */
  grantId: string;
}

// Talento que a origem cita mas o catálogo ainda não tem: escolhe-se pelo nome.
const OFF_CATALOG_TEXT = 'Este talento ainda não está no catálogo.';

/**
 * Uma concessão de talento com escolha ("um dos seguintes talentos"): escolhe-se
 * o número que a origem dá. O que a ficha já escolheu noutra concessão nem
 * aparece. Opção com pré-requisito não cumprido fica travada, com o motivo
 * visível (concessões com `ignorePrerequisites` nunca travam).
 */
const GrantPickStep = ({ plan, draft, patch, grantId }: IProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const [hover, setHover] = useState<string | null>(null);
  const grant = plan.grantPicks.find((g) => g.id === grantId);
  if (!grant) return null;

  const picks = draft.grantPicks[grantId] ?? [];
  const full = picks.length >= grant.need;
  const set = (next: string[]) =>
    patch({ grantPicks: { ...draft.grantPicks, [grantId]: next } });
  const focus =
    grant.options.find((o) => o.name === hover) ??
    grant.options.find((o) => o.name === picks[picks.length - 1]) ??
    grant.options[0];
  const flags = [
    grant.ignorePrerequisites === true ? 'ignora pré-requisitos' : '',
    grant.treatAs ? 'tratado como se tivesse (não ocupa vaga)' : '',
    grant.note ?? '',
  ].filter(Boolean);

  return (
    <div className={handles.luContent}>
      <div className={handles.luPane}>
        <div className={handles.luPaneHead}>
          <h3>{grant.origin}</h3>
          <p>
            Escolha{' '}
            <b>
              {grant.need} {grant.need === 1 ? 'talento' : 'talentos'}
            </b>
            . O que já foi escolhido em outra concessão não aparece.
            {flags.length > 0 && ` ${flags.join(' · ')}.`}
          </p>
        </div>
        <div className={handles.luFilterRow}>
          <span className={handles.luCounter}>
            Escolhidos{' '}
            <b>
              {picks.length}/{grant.need}
            </b>
          </span>
        </div>
        <div
          className={handles.luChoices}
          role="group"
          aria-label={grant.origin}
        >
          {grant.options.map((o) => {
            const on = picks.includes(o.name);
            return (
              <LevelUpChoice
                key={o.name}
                name={o.name}
                description={o.offCatalog ? OFF_CATALOG_TEXT : o.description}
                selected={on}
                locked={!o.ok || (!on && full)}
                tags={
                  o.offCatalog ? (
                    <LevelUpPill>fora do catálogo</LevelUpPill>
                  ) : undefined
                }
                requirement={o.ok ? undefined : o.missing.join(', ')}
                onHover={() => setHover(o.name)}
                onSelect={() => {
                  set(
                    on ? picks.filter((p) => p !== o.name) : [...picks, o.name]
                  );
                  setHover(o.name);
                  sheetSounds.play(on ? 'unpick' : 'pick');
                }}
              />
            );
          })}
        </div>
      </div>
      {focus && (
        <LevelUpDetail
          kind={grant.origin}
          title={focus.name}
          body={focus.offCatalog ? OFF_CATALOG_TEXT : focus.description}
          meta={
            focus.ok ? undefined : (
              <dl>
                <dt>Situação</dt>
                <dd>Falta: {focus.missing.join(', ')}</dd>
              </dl>
            )
          }
        />
      )}
    </div>
  );
};

export default GrantPickStep;
