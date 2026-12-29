/** Wordings the ability cards and the summoning block share. */
import type { ReactNode } from 'react';
import FormulaValue from '@/components/FormulaValue';
import type { IKitActivation } from '@/db/classes/classKit.d';
import type { TSummonActor } from '@/db/summons/summon';
import { limitPeriod } from '@/lib/classDoc/limits';
import { limitText } from '@/lib/classView/usage';
import type { IResolvedCost, IResolvedLimit } from '@/lib/summon/resolve';

const NOBODY = 'Não gasta ação de ninguém.';
const SPENDS_NOTHING = ['conditional', 'free', 'passive', 'narrative'];

export const spenderText = (
  actor: TSummonActor,
  activations: IKitActivation[] = [],
  /** Who answers for the creature: the summoner, or an animal's keeper. */
  owner = 'invocador'
) =>
  actor === 'none' || activations.every((a) => SPENDS_NOTHING.includes(a.kind))
    ? NOBODY
    : actor === 'summoner'
      ? `Quem gasta é o ${owner}.`
      : 'Quem gasta é a criatura.';

export const costFacts = (
  costs: IResolvedCost[],
  hasInvoker: boolean
): ReactNode =>
  costs.length > 0 &&
  costs.map(({ resource, amount, text }, i) =>
    amount ? (
      <span key={i}>
        <FormulaValue
          result={amount}
          unit={text ? `${resource} (${text})` : resource}
          hasInvoker={hasInvoker}
        />
      </span>
    ) : (
      <div key={i}>{text ?? resource}</div>
    )
  );

export const limitFacts = (
  limits: IResolvedLimit[],
  hasInvoker: boolean
): ReactNode =>
  limits.length > 0 &&
  limits.map(({ max, ...limit }, i) =>
    max.state === 'number' ? (
      <div key={i}>{limitText({ ...limit, max: max.value })}</div>
    ) : (
      <span key={i}>
        {limit.appliesTo && `${limit.appliesTo}: `}
        <FormulaValue
          result={max}
          unit={['vezes', limitPeriod(limit)].filter(Boolean).join(' ')}
          hasInvoker={hasInvoker}
        />
      </span>
    )
  );
