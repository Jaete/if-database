'use client';

import type { IMeasure } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IFormulaContext } from '@/lib/summon/formula';
import FormulaField from '../../../FormulaField';
import { put } from '../../draft';
import { useFieldError } from '../../formContext';
import TextInput from '../../TextInput';
import MeasureHandles from './handles';

interface IProps {
  label: string;
  unit?: string;
  value: IMeasure | undefined;
  path: string;
  context: IFormulaContext;
  integer?: boolean;
  onChange: (next: IMeasure) => void;
}

/** A formula with its note; emptied, it stays as {} until saved. */
const Measure = ({
  label,
  unit,
  value,
  path,
  context,
  integer,
  onChange,
}: IProps) => {
  const handles = useCssHandles(MeasureHandles);
  const change = (key: keyof IMeasure, text: string) =>
    onChange(put(value ?? {}, key, text));
  return (
    <div className={handles.smfSummoning}>
      <FormulaField
        label={label}
        unit={unit}
        path={`${path}.formula`}
        error={useFieldError(`${path}.formula`)}
        value={value?.formula ?? ''}
        context={context}
        rules={{ integer }}
        optional
        onChange={(text) => change('formula', text)}
      />
      <TextInput
        label={`Observação: ${label.toLowerCase()}`}
        path={`${path}.note`}
        value={value?.note}
        onChange={(text) => change('note', text)}
      />
    </div>
  );
};

export default Measure;
