'use client';

import type { ISummonCost, ISummonUsage } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IFormulaContext } from '@/lib/summon/formula';
import { put } from '../draft';
import CostItem from './CostItem';
import CostsHandles from './handles';

interface IProps {
  value: ISummonUsage;
  path: string;
  context: IFormulaContext;
  onChange: (next: ISummonUsage) => void;
}

const Costs = ({ value, path, context, onChange }: IProps) => {
  const handles = useCssHandles(CostsHandles);
  const costs = value.costs ?? [];
  const set = (next: ISummonCost[]) => onChange(put(value, 'costs', next));
  return (
    <div className={handles.smfUsage} data-path={`${path}.costs`}>
      {costs.map((cost, i) => (
        <CostItem
          key={i}
          cost={cost}
          path={`${path}.costs[${i}]`}
          context={context}
          onChange={(next) => set(costs.map((c, j) => (j === i ? next : c)))}
          onRemove={() => set(costs.filter((_, j) => j !== i))}
        />
      ))}
      <button
        type="button"
        className={handles.smfAdd}
        onClick={() => set([...costs, { resource: 'MP' }])}
      >
        Adicionar custo
      </button>
    </div>
  );
};

export default Costs;
