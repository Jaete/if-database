'use client';

import type { IKitLimit } from '@/db/classes/classKit.d';
import type { ISummonLimit } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { LIMIT_PERIODS } from '@/lib/classDoc/limits';
import type { IFormulaContext } from '@/lib/summon/formula';
import FormulaField from '../../../FormulaField';
import { put } from '../../draft';
import { useFormErrors } from '../../formContext';
import SelectInput from '../../SelectInput';
import TextInput from '../../TextInput';
import LimitItemHandles from './handles';

const PERIOD_OPTIONS: [string, string][] = [
  ...Object.entries(LIMIT_PERIODS),
  ['custom', 'Outro (escrever)'],
];

interface IProps {
  limit: ISummonLimit;
  path: string;
  context: IFormulaContext;
  onChange: (next: ISummonLimit) => void;
  onRemove: () => void;
}

const LimitItem = ({ limit, path, context, onChange, onRemove }: IProps) => {
  const handles = useCssHandles(LimitItemHandles);
  const errors = useFormErrors();
  return (
    <div className={handles.smfItem}>
      <div className={handles.smfPair}>
        <FormulaField
          label="Máximo de usos"
          path={`${path}.max`}
          error={errors.get(`${path}.max`)}
          value={limit.max}
          context={context}
          rules={{ integer: true }}
          onChange={(max) => onChange({ ...limit, max })}
        />
        <SelectInput
          label="Período"
          path={`${path}.per`}
          value={limit.per}
          options={PERIOD_OPTIONS}
          onChange={(per) =>
            onChange({ ...limit, per: per as IKitLimit['per'] })
          }
        />
        <TextInput
          label={limit.per === 'custom' ? 'Qual período' : 'Rótulo'}
          path={`${path}.label`}
          value={limit.label}
          onChange={(label) => onChange(put(limit, 'label', label))}
        />
        <TextInput
          label="Como recupera"
          path={`${path}.reset`}
          value={limit.reset}
          onChange={(reset) => onChange(put(limit, 'reset', reset))}
        />
      </div>
      <TextInput
        label="Vale para"
        path={`${path}.appliesTo`}
        value={limit.appliesTo}
        onChange={(text) => onChange(put(limit, 'appliesTo', text))}
      />
      <button type="button" className={handles.smfRemove} onClick={onRemove}>
        Remover limite
      </button>
    </div>
  );
};

export default LimitItem;
