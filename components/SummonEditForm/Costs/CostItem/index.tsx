'use client';

import type { ISummonCost } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IFormulaContext } from '@/lib/summon/formula';
import FormulaField from '../../../FormulaField';
import { put } from '../../draft';
import { useFormErrors } from '../../formContext';
import TextInput from '../../TextInput';
import CostItemHandles from './handles';

interface IProps {
  cost: ISummonCost;
  path: string;
  context: IFormulaContext;
  onChange: (next: ISummonCost) => void;
  onRemove: () => void;
}

const CostItem = ({ cost, path, context, onChange, onRemove }: IProps) => {
  const handles = useCssHandles(CostItemHandles);
  const errors = useFormErrors();
  return (
    <div className={handles.smfItem}>
      <div className={handles.smfPair}>
        <TextInput
          label="Recurso"
          path={`${path}.resource`}
          placeholder="Ex.: MP"
          value={cost.resource}
          onChange={(resource) => onChange({ ...cost, resource })}
        />
        <FormulaField
          label="Quantidade"
          path={`${path}.amount`}
          error={errors.get(`${path}.amount`)}
          value={cost.amount ?? ''}
          context={context}
          rules={{ integer: true }}
          optional
          onChange={(amount) => onChange(put(cost, 'amount', amount))}
        />
      </div>
      <TextInput
        label="Observação do custo"
        path={`${path}.text`}
        value={cost.text}
        onChange={(text) => onChange(put(cost, 'text', text))}
      />
      <button type="button" className={handles.smfRemove} onClick={onRemove}>
        Remover custo
      </button>
    </div>
  );
};

export default CostItem;
