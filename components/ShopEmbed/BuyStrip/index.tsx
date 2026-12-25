'use client';

import { useEffect, useRef } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { LockIcon, PlusIcon } from '../../Icons';
import ShopStepper from '../../ShopStepper';
import BuyStripHandles from './handles';

interface IProps {
  name: string;
  pack: number;
  /** Packs already in the cart. */
  packs: number;
  /** Why it cannot be bought; empty when it can. */
  lock: string;
  onChange: (packs: number) => void;
}

/** The buying strip under a shop card, always the same height. */
const BuyStrip = ({ name, pack, packs, lock, onChange }: IProps) => {
  const handles = useCssHandles(BuyStripHandles);
  const ref = useRef<HTMLDivElement>(null);
  /** The pressed button is swapped out: its replacement takes the focus. */
  const refocus = useRef(false);
  const inCart = packs > 0;

  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const buttons = ref.current?.querySelectorAll('button');
    buttons?.[buttons.length - 1]?.focus();
  }, [inCart]);

  const change = (next: number) => {
    if (next > 0 !== inCart) refocus.current = true;
    onChange(next);
  };

  return (
    <div ref={ref} className={handles.shopStrip}>
      {lock ? (
        <>
          <LockIcon />
          <span>{lock}</span>
        </>
      ) : inCart ? (
        <>
          <span className={handles.shopStripText}>No carrinho</span>
          <ShopStepper
            name={name}
            packs={packs}
            pack={pack}
            min={0}
            onChange={change}
          />
        </>
      ) : (
        <button
          type="button"
          className={handles.shopStripAdd}
          aria-label={`Adicionar ${name} ao carrinho`}
          onClick={() => change(1)}
        >
          <PlusIcon />
          Adicionar
        </button>
      )}
    </div>
  );
};

export default BuyStrip;
