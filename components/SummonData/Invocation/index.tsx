'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { formulaReading, type IResolvedForm } from '@/lib/summon/resolve';
import FormulaValue from '@/components/FormulaValue';
import PowerUsage from '@/components/PowerUsage';
import StatSection from '@/components/StatSection';
import { costFacts, limitFacts, spenderText } from '../usage';
import InvocationHandles from './handles';

type TSummoning = NonNullable<IResolvedForm['summoning']>;
type TDuration = NonNullable<TSummoning['duration']>;

interface IProps {
  summoning: TSummoning;
  hasInvoker: boolean;
}

const UNITS: Record<Exclude<TDuration['unit'], 'custom'>, [string, string]> = {
  round: ['rodada', 'rodadas'],
  minute: ['minuto', 'minutos'],
  hour: ['hora', 'horas'],
  day: ['dia', 'dias'],
};

const unitOf = ({ unit, value }: TDuration) => {
  if (unit === 'custom') return undefined;
  const [one, many] = UNITS[unit];
  return value?.state === 'number' && value.value === 1 ? one : many;
};

const Invocation = ({ summoning, hasInvoker }: IProps) => {
  const handles = useCssHandles(InvocationHandles);
  const {
    usage,
    costs,
    limits,
    castRange,
    maxDistance,
    duration,
    activeLimit,
    resummon,
  } = summoning;

  /** The number first, the text that goes with it under it. */
  const measure = (
    data?: TSummoning['castRange'],
    unit?: string
  ): ReactNode => {
    if (!data?.value && !data?.note) return null;
    return (
      <>
        {data.value && (
          <FormulaValue
            result={data.value}
            unit={unit}
            hasInvoker={hasInvoker}
          />
        )}
        {data.note && <div>{data.note}</div>}
      </>
    );
  };

  // "1 criatura ativa por invocador" reads as one sentence.
  const active =
    activeLimit?.value?.state === 'number' && activeLimit.note
      ? `${formulaReading(activeLimit.value)} ${activeLimit.note}`
      : measure(activeLimit);
  const uses = limitFacts(limits, hasInvoker);
  const again = [
    resummon?.afterDismissal,
    resummon?.afterDefeat,
    resummon?.recovery,
  ].filter(Boolean);

  const facts: [string, ReactNode][] = [
    ['Custo', costFacts(costs, hasInvoker)],
    ['Gatilho', usage.trigger],
    ['Duração', measure(duration, duration && unitOf(duration))],
    ['Onde aparece', measure(castRange, 'm do invocador')],
    ['Distância máxima', measure(maxDistance, 'm do invocador')],
    ['Turno', summoning.turn],
    [
      'Limite',
      (active || uses) && (
        <>
          {active && <div>{active}</div>}
          {uses}
        </>
      ),
    ],
    ['Dispensar', summoning.dismissal],
    ['Termina com', summoning.endsWhen],
    [
      'Reinvocação',
      again.length > 0 && again.map((text, i) => <div key={i}>{text}</div>),
    ],
    ['Requisitos', summoning.requirements],
  ];

  return (
    <StatSection title="Invocação">
      <div className={handles.summonInvocationUse}>
        <PowerUsage
          usage={{
            activations: usage.activations ?? [],
            activationMode: usage.activationMode,
          }}
          meaning={spenderText('summoner', usage.activations)}
          extra={facts}
        />
      </div>
      {summoning.description && (
        <p className={handles.summonInvocationNote}>{summoning.description}</p>
      )}
    </StatSection>
  );
};

export default Invocation;
