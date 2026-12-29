'use client';

import type { ReactNode } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IResolvedPower } from '@/lib/summon/resolve';
import AbilityCard from '@/components/AbilityCard';
import FormulaValue from '@/components/FormulaValue';
import PowerUsage from '@/components/PowerUsage';
import Details from '../Details';
import { costFacts, limitFacts, spenderText } from '../usage';
import PowerCardHandles from './handles';

interface IProps {
  resolved: IResolvedPower;
  hasInvoker: boolean;
  owner?: string;
}

const PowerCard = ({ resolved, hasInvoker, owner }: IProps) => {
  const handles = useCssHandles(PowerCardHandles);
  const { canEdit } = useAuth();
  const { power, costs, limits, values } = resolved;

  // Everything after the activation goes as facts, to keep this order.
  const facts: [string, ReactNode][] = [
    ['Custo', costFacts(costs, hasInvoker)],
    ['Gatilho', power.trigger],
    ['Duração', power.duration],
    ['Alcance', power.range],
    ['Alvo', power.target],
    ['Limite', limitFacts(limits, hasInvoker)],
    ...values.map(({ label, unit, value }): [string, ReactNode] => [
      label,
      <FormulaValue
        key={label}
        result={value}
        unit={unit}
        hasInvoker={hasInvoker}
      />,
    ]),
    ['Requisitos', power.requirements],
  ];

  return (
    <AbilityCard
      name={power.name}
      footer={
        <>
          <div className={handles.summonPowerUse}>
            <PowerUsage
              usage={{
                activations: power.activations ?? [],
                activationMode: power.activationMode,
              }}
              meaning={spenderText(power.actor, power.activations, owner)}
              extra={facts}
            />
          </div>
          {power.description && (
            <Details label="Descrição completa">{power.description}</Details>
          )}
          {canEdit && power.classPowerId && (
            <p className={handles.summonPowerStaff}>
              Poder da classe: {power.classPowerId}
            </p>
          )}
        </>
      }
    >
      {power.summary}
    </AbilityCard>
  );
};

export default PowerCard;
