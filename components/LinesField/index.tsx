'use client';

import { useRef } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import { fieldAria } from '../FieldFrame/aria';
import FieldFrameHandles from '../FieldFrame/handles';
import { PlusIcon, TrashIcon } from '../Icons';
import LinesFieldHandles from './handles';
import '@/styles/components/linesField.scss';

interface IProps {
  /** Prefixo dos ids; a linha `i` é `${id}-${i}`. */
  id: string;
  label: string;
  values: readonly string[];
  onChange: (next: string[]) => void;
  min: number;
  max: number;
  /** Limite de caracteres de cada linha (mostra o aviso ao passar). */
  maxLength: number;
  addLabel: string;
  /** Rótulo acessível da linha `index` (base 0). */
  lineLabel: (index: number) => string;
  /** Erro da linha `index` (base 0) e da lista inteira. */
  lineError?: (index: number) => string | null | undefined;
  error?: string | null;
}

/** Lista de textos curtos (frases do hero, itens do mapa, citação). */
const LinesField = ({
  id,
  label,
  values,
  onChange,
  min,
  max,
  maxLength,
  addLabel,
  lineLabel,
  lineError,
  error,
}: IProps) => {
  const handles = useCssHandles(LinesFieldHandles);
  const frame = useCssHandles(FieldFrameHandles);

  const rootRef = useRef<HTMLDivElement>(null);

  // Remover tira o botão focado do DOM: o foco vai para a linha que o herda.
  const remove = (index: number) => {
    onChange(values.filter((_, i) => i !== index));
    const target = Math.min(index, values.length - 2);
    requestAnimationFrame(() => {
      const rows = rootRef.current?.querySelectorAll<HTMLElement>('input');
      (
        rows?.[target] ?? rootRef.current?.querySelector<HTMLElement>('button')
      )?.focus();
    });
  };

  const edit = (index: number, next: string) =>
    onChange(values.map((value, i) => (i === index ? next : value)));

  return (
    <FieldFrame
      id={id}
      label={`${label} (${values.length} de ${max})`}
      error={error}
      labelFor={false}
    >
      <div
        ref={rootRef}
        className={handles.linesField}
        role="group"
        aria-labelledby={`${id}-label`}
      >
        {values.map((value, index) => {
          const lineId = `${id}-${index}`;
          const lineProblem = lineError?.(index);
          const over = value.trim().length > maxLength;
          const problem =
            lineProblem ?? (over ? `Passa de ${maxLength} caracteres.` : null);
          return (
            <div key={index} className={handles.linesFieldRow}>
              <span className={handles.linesFieldNumber} aria-hidden="true">
                {index + 1}
              </span>
              <input
                id={lineId}
                className={frame.fieldFrameInput}
                type="text"
                value={value}
                aria-label={lineLabel(index)}
                onChange={(event) => edit(index, event.target.value)}
                {...fieldAria(lineId, { hasHint: false, error: problem })}
              />
              <button
                type="button"
                className={handles.linesFieldRemove}
                aria-label={`Remover ${lineLabel(index).toLowerCase()}`}
                disabled={values.length <= min}
                onClick={() => remove(index)}
              >
                <TrashIcon />
              </button>
            </div>
          );
        })}
        <div className={handles.linesFieldAddRow}>
          <button
            type="button"
            className={handles.linesFieldAdd}
            disabled={values.length >= max}
            onClick={() => onChange([...values, ''])}
          >
            <PlusIcon />
            {addLabel}
          </button>
        </div>
      </div>
    </FieldFrame>
  );
};

export default LinesField;
