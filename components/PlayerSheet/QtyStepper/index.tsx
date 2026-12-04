'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import QtyStepperHandles from './handles';

interface IProps {
  value: number;
  /** Chamado com o número já inteiro e sem passar de `min`. */
  onChange: (next: number) => void;
  label: string;
  /** De quanto em quanto o − e o + andam (o pacote da munição). */
  step?: number;
  min?: number;
  /** O campo só mostra o número (a escolha pelo catálogo anda em pacotes). */
  fixed?: boolean;
}

/** Quantidade: − número +. O número também aceita digitação, salvo `fixed`. */
const MAX_QTY = 999_999; // teto técnico do servidor

const QtyStepper = ({
  value,
  onChange,
  label,
  step = 1,
  min = 0,
  fixed = false,
}: IProps) => {
  const handles = useCssHandles(QtyStepperHandles);
  const clamp = (n: number) =>
    Number.isFinite(n) ? Math.min(MAX_QTY, Math.max(min, Math.floor(n))) : min;
  // Texto em edição: o campo vazio é estado de edição; ao sair volta ao último
  // valor válido.
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <span className={handles.sheetStep} role="group" aria-label={label}>
      <button
        type="button"
        className={handles.sheetStepBtn}
        aria-label={step > 1 ? `Menos ${step}` : 'Menos um'}
        onClick={() => onChange(clamp(value - step))}
      >
        −
      </button>
      <input
        type="number"
        className={handles.sheetStepInput}
        min={min}
        step={1}
        max={MAX_QTY}
        value={draft ?? value}
        readOnly={fixed}
        aria-label="Quantidade"
        onChange={(event) => {
          const text = event.target.value;
          if (text === '') {
            setDraft('');
            return;
          }
          const parsed = parseInt(text, 10);
          if (Number.isNaN(parsed)) return;
          const next = clamp(parsed);
          setDraft(null);
          onChange(next);
        }}
        onBlur={() => setDraft(null)}
      />
      <button
        type="button"
        className={handles.sheetStepBtn}
        aria-label={step > 1 ? `Mais ${step}` : 'Mais um'}
        onClick={() => onChange(clamp(value + step))}
      >
        +
      </button>
    </span>
  );
};

export default QtyStepper;
