'use client';

import type { IDivineTrait } from '@/db/deities/deity';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IDivineGrants } from '@/lib/pantheon/divineGrants';
import { formatModifier } from '@/lib/stats';
import GameText from '../GameText';
import DivineTraitHandles from './handles';
import '@/styles/components/divineTrait.scss';

interface IProps {
  trait: IDivineTrait;
  /** On a character sheet: what it takes from the trait by itself. */
  sheet?: {
    grants: IDivineGrants;
    picked?: string;
    /** Absent when the viewer may not (or no longer can) pick. */
    onPick?: (skill: string) => void;
    busy?: boolean;
    error?: string;
  };
}

/** A deity's trait: the text and, on a sheet, which part is already counted. */
const DivineTrait = ({ trait, sheet }: IProps) => {
  const handles = useCssHandles(DivineTraitHandles);
  const grants = sheet?.grants;
  const applied = [
    ...Object.entries(grants?.skills ?? {}).map(
      ([skill, value]) => `${formatModifier(value)} em ${skill}`
    ),
    ...(grants?.resistances ?? []).map((type) => `Resistência: ${type}`),
    ...(grants?.swim ? ['Deslocamento de natação igual ao de caminhada'] : []),
    ...(sheet?.picked ? [`Proficiência em ${sheet.picked}`] : []),
  ];

  return (
    <div className={handles.divineTrait}>
      <div className={handles.divineTraitHead}>
        <span className={handles.divineTraitLabel}>Traço Divino</span>
        <strong className={handles.divineTraitName}>{trait.name}</strong>
      </div>
      <GameText text={trait.text} />
      {trait.effect && (
        <>
          <span className={handles.divineTraitLabel}>Efeito</span>
          <GameText text={trait.effect} />
        </>
      )}
      {sheet && (
        <div className={handles.divineTraitApplied}>
          {applied.length > 0 && (
            <>
              <span className={handles.divineTraitLabel}>
                Já aplicado na ficha
              </span>
              <ul className={handles.divineTraitList}>
                {applied.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          )}
          {grants?.choice && (sheet.onPick || !sheet.picked) && (
            <div
              className={handles.divineTraitChoice}
              role="group"
              aria-label="Proficiência do Traço Divino"
            >
              <span>
                {sheet.picked
                  ? 'Trocar a proficiência:'
                  : sheet.onPick
                    ? 'Escolha a proficiência:'
                    : `Proficiência ainda não escolhida: ${grants.choice.join(' ou ')}.`}
              </span>
              {sheet.onPick &&
                grants.choice.map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    className={`${handles.divineTraitOption}${
                      skill === sheet.picked
                        ? ` ${applyModifiers(handles.divineTraitOption, 'on')}`
                        : ''
                    }`}
                    aria-pressed={skill === sheet.picked}
                    disabled={sheet.busy || skill === sheet.picked}
                    onClick={() => sheet.onPick?.(skill)}
                  >
                    {skill}
                  </button>
                ))}
            </div>
          )}
          {sheet.error && (
            <span className={handles.divineTraitError} role="alert">
              {sheet.error}
            </span>
          )}
          <span className={handles.divineTraitNote}>
            {applied.length > 0 || grants?.choice
              ? 'O restante do traço você aplica à mão.'
              : 'Nada deste traço entra nos números da ficha: aplique à mão.'}
            {grants?.byHand ? ` Inclusive ${grants.byHand}` : ''}
          </span>
        </div>
      )}
    </div>
  );
};

export default DivineTrait;
