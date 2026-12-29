'use client';

import { useState } from 'react';
import type { ISummonView, TUse } from '@/db/summons/summon';
import type { IInvokerContext } from '@/lib/summon/formula';
import { resolveSummon } from '@/lib/summon/resolve';

/** A made-up level 3 summoner, only to show the accounts. Not a rule. */
const EXAMPLE: IInvokerContext = {
  level: 3,
  proficiency: 2,
  mods: { str: 0, dex: 0, con: 0, int: 0, wis: 3, cha: 0 },
  scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 },
};

interface IOptions {
  summon: ISummonView;
  invoker?: IInvokerContext;
  initialFormId?: string;
  use: TUse;
}

export const useSummonData = ({
  summon,
  invoker,
  initialFormId,
  use,
}: IOptions) => {
  const [formId, setFormId] = useState(initialFormId);
  const [calcFor, setCalcFor] = useState('');
  const used = invoker ?? (calcFor === 'example' ? EXAMPLE : undefined);
  // A form removed meanwhile falls back to the initial one.
  const resolve = (context?: IInvokerContext) =>
    resolveSummon(summon, formId, context, use) ??
    resolveSummon(summon, undefined, context, use);
  const resolved = resolve(used);
  // Whether any number depends on who is responsible: read without anyone.
  const open = JSON.stringify(used ? resolve() : resolved, (key, value) =>
    key === 'form' || key === 'power' ? undefined : value
  )?.includes('"state":"open"');

  return {
    resolved,
    setFormId,
    calcFor,
    setCalcFor,
    hasInvoker: !!used,
    open,
  };
};
