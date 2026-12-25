'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { PURCHASE_MAX_PACKS } from '@/lib/sheetPurchase';
import ShopStepperHandles from './handles';
import '@/styles/components/shopStepper.scss';

interface IProps {
  /** Item name, for the screen reader. */
  name: string;
  packs: number;
  /** Units in one pack: what the number shows and the buttons move. */
  pack: number;
  /** Zero lets the minus button take the item out. */
  min: 0 | 1;
  onChange: (packs: number) => void;
}

/** How much of a shop item is in the cart. */
const ShopStepper = ({ name, packs, pack, min, onChange }: IProps) => {
  const handles = useCssHandles(ShopStepperHandles);
  return (
    <span
      className={handles.shopStep}
      role="group"
      aria-label={`Quantidade de ${name}`}
    >
      <button
        type="button"
        className={handles.shopStepBtn}
        aria-label={`Menos ${pack}`}
        disabled={packs <= min}
        onClick={() => onChange(packs - 1)}
      >
        −
      </button>
      <output className={handles.shopStepValue}>{packs * pack}</output>
      <button
        type="button"
        className={handles.shopStepBtn}
        aria-label={`Mais ${pack}`}
        disabled={packs >= PURCHASE_MAX_PACKS}
        onClick={() => onChange(packs + 1)}
      >
        +
      </button>
    </span>
  );
};

export default ShopStepper;
