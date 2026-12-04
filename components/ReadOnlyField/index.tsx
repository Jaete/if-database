'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import ReadOnlyFieldHandles from './handles';
import '@/styles/components/readOnlyField.scss';

interface IProps {
  id: string;
  label: string;
  /** O que vale hoje, em texto. */
  value: string;
  /** Explica de onde vem o valor. */
  hint?: string;
}

/** Valor que o painel mostra mas não deixa mudar (caixa tracejada). */
const ReadOnlyField = ({ id, label, value, hint }: IProps) => {
  const handles = useCssHandles(ReadOnlyFieldHandles);

  return (
    <FieldFrame id={id} label={label} hint={hint} labelFor={false}>
      <div className={handles.readOnlyField} role="note">
        <span className={handles.readOnlyFieldValue}>{value}</span>
      </div>
    </FieldFrame>
  );
};

export default ReadOnlyField;
