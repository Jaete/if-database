'use client';

import type { ISummonValue } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IFormulaContext } from '@/lib/summon/formula';
import FormulaField from '../../../FormulaField';
import { put } from '../../draft';
import { useFieldError } from '../../formContext';
import TextInput from '../../TextInput';
import ValueFieldsHandles from './handles';

interface IProps {
  value: ISummonValue;
  path: string;
  context: IFormulaContext;
  onChange: (next: ISummonValue) => void;
  onRemove: () => void;
}

const ValueFields = ({ value, path, context, onChange, onRemove }: IProps) => {
  const handles = useCssHandles(ValueFieldsHandles);
  return (
    <div className={handles.smfValue}>
      <div className={handles.smfPair}>
        <TextInput
          label="Nome do valor"
          path={`${path}.label`}
          value={value.label}
          onChange={(label) => onChange({ ...value, label })}
        />
        <TextInput
          label="Unidade"
          path={`${path}.unit`}
          value={value.unit}
          onChange={(unit) => onChange(put(value, 'unit', unit))}
        />
      </div>
      <FormulaField
        label={`Fórmula: ${value.label || 'valor'}`}
        path={`${path}.formula`}
        error={useFieldError(`${path}.formula`)}
        value={value.formula}
        context={context}
        onChange={(formula) => onChange({ ...value, formula })}
      />
      <button
        type="button"
        className={handles.smfFormsRemove}
        onClick={onRemove}
      >
        Remover valor
      </button>
    </div>
  );
};

export default ValueFields;
