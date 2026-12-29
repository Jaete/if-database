'use client';

import { useAuth } from '@/app/context/AuthContext';
import { useCssHandles } from '@/hooks/useCssHandles';
import { formulaNumber, type TFormulaResult } from '@/lib/summon/formula';
import FormulaValueHandles from './handles';
import '@/styles/components/formulaValue.scss';

interface IProps {
  result: TFormulaResult;
  /** A summoner's numbers were given: what stays open is missing on them. */
  hasInvoker?: boolean;
  unit?: string;
  /** Writes "+3" for a positive number. */
  signed?: boolean;
}

/** A formula as read: a number, the words, what is missing or what is wrong. */
const FormulaValue = ({ result, hasInvoker, unit, signed }: IProps) => {
  const handles = useCssHandles(FormulaValueHandles);
  const { canEdit } = useAuth();
  const suffix = unit ? ` ${unit}` : '';

  if (result.state === 'invalid') {
    return canEdit ? (
      <span className={handles.formulaValue}>
        <span className={handles.formulaValueError}>
          Fórmula inválida. {result.error}
        </span>
        <span className={handles.formulaValueCode}>
          {result.text || '(vazia)'}
        </span>
      </span>
    ) : (
      <span className={handles.formulaValue}>—</span>
    );
  }

  if (result.state === 'open') {
    return (
      <span className={handles.formulaValue}>
        {hasInvoker ? (
          <>
            <span className={handles.formulaValueMissing}>
              Falta {result.missing.join(' e ')} na ficha
            </span>
            <span className={handles.formulaValueReading}>
              {result.text}
              {suffix}
            </span>
          </>
        ) : (
          `${result.text}${suffix}`
        )}
      </span>
    );
  }

  const number = formulaNumber(result.value);
  const shown = signed && result.value >= 0 ? `+${number}` : number;
  // A plain number reads as itself: nothing to explain under it.
  if (result.text === number) {
    return (
      <span className={handles.formulaValue}>
        {shown}
        {suffix}
      </span>
    );
  }

  return (
    <span className={handles.formulaValue}>
      <span className={handles.formulaValueNumber}>{shown}</span>
      <span className={handles.formulaValueUnit}>{suffix}</span>
      <span className={handles.formulaValueReading}>{result.text}</span>
    </span>
  );
};

export default FormulaValue;
