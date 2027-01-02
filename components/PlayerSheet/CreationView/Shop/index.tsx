'use client';

import { useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { spentOf } from '@/lib/creationShop';
import { plural } from '@/lib/plural';
import LevelUpButton from '@/components/LevelUpButton';
import { formatNumber } from '../../sheetData';
import { useStep } from '../useStep';
import Layer from './Layer';
import CreationShopHandles from './handles';
import '@/styles/components/creationShop.scss';

/** The way into the shop, on the equipment step: optional, reversible. */
const Shop = () => {
  const handles = useCssHandles(CreationShopHandles);
  const { creation, data } = useStep();
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLDivElement>(null);
  const budget = data.creation.startingGil;
  const cart = data.creation.shop?.cart ?? [];
  const spent = spentOf(data.creation.shop?.granted);

  const close = () => {
    setOpen(false);
    requestAnimationFrame(() =>
      openerRef.current?.querySelector('button')?.focus()
    );
  };

  return (
    <div ref={openerRef} className={handles.crShopCard}>
      <span className={handles.crShopSum}>
        <b>Loja</b>
        <small>
          {budget === undefined
            ? 'Abre quando a ficha tiver o Gil inicial.'
            : cart.length
              ? `${plural(cart.length, 'item', 'itens')} no carrinho · ${formatNumber(spent)} gil gastos · sobram ${formatNumber(budget - spent)}`
              : `Opcional: gaste até ${formatNumber(budget)} gil. O que sobrar fica na ficha.`}
        </small>
      </span>
      <LevelUpButton
        disabled={!creation.canEdit || (budget === undefined && !cart.length)}
        onClick={() => setOpen(true)}
      >
        {cart.length ? 'Ver a loja e o carrinho' : 'Abrir a loja'}
      </LevelUpButton>
      {open && <Layer budget={budget} onClose={close} />}
    </div>
  );
};

export default Shop;
