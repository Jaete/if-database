'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ITEM_QTY_MAX } from '@/lib/adventureLedger';
import QtyCellHandles from './handles';

interface IProps {
  value: number;
  /** Accessible name: who gets it. */
  label: string;
  onChange: (next: number) => void;
}

/** − number + of one matrix cell: 0 (nothing) to 999. */
const QtyCell = ({ value, label, onChange }: IProps) => {
  const handles = useCssHandles(QtyCellHandles);
  return (
    <span
      className={`${handles.adventureGrantQty}${
        value === 0
          ? ` ${applyModifiers(handles.adventureGrantQty, 'zero')}`
          : ''
      }`}
    >
      <button
        type="button"
        aria-label={`Menos para ${label}`}
        disabled={value <= 0}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output aria-label={`Quantidade para ${label}`}>{value}</output>
      <button
        type="button"
        aria-label={`Mais para ${label}`}
        disabled={value >= ITEM_QTY_MAX}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </span>
  );
};

export default QtyCell;
