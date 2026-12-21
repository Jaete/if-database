'use client';

import { useId } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { assignableShops, type IShop } from '@/lib/itemCatalog';
import ShopSelectHandles from './handles';
import '@/styles/components/itemImportCsv.scss';

interface IProps {
  shops: readonly IShop[];
  value: string;
  onChange: (shop: string) => void;
  label?: string;
  // Rótulo acessível quando vários seletores dividem a tela.
  ariaLabel?: string;
}

/** A seção onde a categoria nova entra: todas as lojas, menos a reservada. */
const ShopSelect = ({
  shops,
  value,
  onChange,
  label = 'Seção',
  ariaLabel,
}: IProps) => {
  const handles = useCssHandles(ShopSelectHandles);
  const id = useId();
  return (
    <label className={handles.itemCsvField} htmlFor={id}>
      {label}
      <select
        id={id}
        className={handles.itemCsvSelect}
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
      >
        {assignableShops(shops).map((shop) => (
          <option key={shop.id} value={shop.id}>
            {shop.label}
          </option>
        ))}
      </select>
    </label>
  );
};

export default ShopSelect;
