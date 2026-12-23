'use client';

import type { IRaceChoiceRule } from '@/db/races/race.d';
import type { IRaceChoice } from '@/lib/catalogChoice';
import { pointsText } from '@/lib/hybrid/builder';
import { useCssHandles } from '@/hooks/useCssHandles';
import { PencilIcon, TrashIcon } from '../../Icons';
import RaceGhostAdd from '../../RaceGhostAdd';
import RaceIconButton from '../../RaceIconButton';
import type { IRaceActions } from '../types';
import ChoiceRulesHandles from './handles';

interface IProps {
  rules: IRaceChoiceRule[];
  actions: IRaceActions;
  /** Modo escolha da ficha: avisa onde a mistura é montada. */
  choice?: IRaceChoice;
  raceSlug?: string;
}

const summaryOf = (rule: IRaceChoiceRule): [string, string] => {
  if (rule.kind === 'dominantBlood') {
    return [
      'Escolha 1 raça',
      'Escolha qual das duas origens é a dominante. Dela vêm de graça as habilidades compartilhadas, inclusive as limitações.',
    ];
  }
  const budget = rule.points ? pointsText(rule.points) : 'pontos';
  return [
    budget,
    `Gaste até ${budget} em habilidades das duas origens. Cada habilidade tem o seu custo.`,
  ];
};

/**
 * As regras de escolha da raça mista: um trilho numerado, e não cards de
 * habilidade — o personagem não ganha estas regras, ele as segue para montar
 * a ficha.
 */
const ChoiceRules = ({ rules, actions, choice, raceSlug }: IProps) => {
  const handles = useCssHandles(ChoiceRulesHandles);
  const { canEdit } = actions;
  const race = choice?.catalog.find((r) => r.slug === raceSlug);
  // The mix is put together outside the codex; this page only reads the rules.
  const builtOutside =
    !!choice?.builder && !!race && choice.draft?.slug === raceSlug;

  return (
    <>
      <p className={handles.raceRulesLead}>
        O que o personagem ganha vem das raças que o formam. As regras abaixo
        dizem como montar isso na ficha; elas não são habilidades que o
        personagem recebe.
      </p>
      {builtOutside && (
        <p className={handles.raceRulesLead} role="note">
          {choice?.builder}
        </p>
      )}
      <ol className={handles.raceRules}>
        <li className={handles.raceRule}>
          <span className={handles.raceRuleSeal} aria-hidden="true">
            1
          </span>
          <div className={handles.raceRuleBody}>
            <div className={handles.raceRuleHead}>
              <h3>Raças de origem</h3>
              <span className={handles.raceRulePill}>Campo da ficha</span>
              {canEdit && (
                <span className={handles.raceRuleFixed}>
                  fixo · vem da ficha
                </span>
              )}
            </div>
            <p className={handles.raceRuleSum}>
              O Mestiço reúne duas ascendências. Elas são registradas na ficha.
            </p>
          </div>
        </li>
        {rules.map((rule, i) => {
          const [pill, sum] = summaryOf(rule);
          return (
            <li key={`${i}-${rule.name}`} className={handles.raceRule}>
              <span className={handles.raceRuleSeal} aria-hidden="true">
                {i + 2}
              </span>
              <div className={handles.raceRuleBody}>
                <div className={handles.raceRuleHead}>
                  <h3>{rule.name}</h3>
                  <span className={handles.raceRulePill}>{pill}</span>
                  {canEdit && (
                    <span className={handles.raceRuleTools}>
                      <RaceIconButton
                        small
                        label={`Editar ${rule.name}`}
                        icon={<PencilIcon />}
                        onClick={() => actions.editRule(i)}
                      />
                      <RaceIconButton
                        small
                        danger
                        label={`Excluir ${rule.name}`}
                        icon={<TrashIcon />}
                        onClick={() => actions.deleteRule(i)}
                      />
                    </span>
                  )}
                </div>
                <p className={handles.raceRuleSum}>{sum}</p>
                {rule.description && (
                  <details className={handles.raceRuleSrc}>
                    <summary>Texto da regra</summary>
                    <p>{rule.description}</p>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {canEdit && (
        <RaceGhostAdd label="Regra de escolha" onClick={actions.addRule} />
      )}
    </>
  );
};

export default ChoiceRules;
