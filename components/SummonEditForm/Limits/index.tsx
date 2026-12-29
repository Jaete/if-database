'use client';

import type { ISummonLimit, ISummonUsage } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IFormulaContext } from '@/lib/summon/formula';
import { put } from '../draft';
import LimitItem from './LimitItem';
import LimitsHandles from './handles';

interface IProps {
  value: ISummonUsage;
  path: string;
  context: IFormulaContext;
  onChange: (next: ISummonUsage) => void;
}

const Limits = ({ value, path, context, onChange }: IProps) => {
  const handles = useCssHandles(LimitsHandles);
  const limits = value.limits ?? [];
  const set = (next: ISummonLimit[]) => onChange(put(value, 'limits', next));
  return (
    <div className={handles.smfUsage} data-path={`${path}.limits`}>
      {limits.map((limit, i) => (
        <LimitItem
          key={i}
          limit={limit}
          path={`${path}.limits[${i}]`}
          context={context}
          onChange={(next) => set(limits.map((l, j) => (j === i ? next : l)))}
          onRemove={() => set(limits.filter((_, j) => j !== i))}
        />
      ))}
      <button
        type="button"
        className={handles.smfAdd}
        onClick={() => set([...limits, { max: '1', per: 'own-turn' }])}
      >
        Adicionar limite de uso
      </button>
    </div>
  );
};

export default Limits;
