'use client';

import { useState } from 'react';
import { assignableShops, type IShopView } from '@/lib/itemCatalog';

const STORAGE_KEY = 'ifdb:items:new-category-shop';

const readLast = (): string | null => {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const writeLast = (id: string) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Navegador sem armazenamento: a escolha só não é lembrada.
  }
};

/**
 * A seção das categorias novas de uma importação. Começa na seção aberta no
 * catálogo, senão na última usada, senão na primeira; nunca fica vazia nem
 * cai na reservada.
 */
export const useNewShop = (
  shops: IShopView[],
  preferred?: string | null
): [string, (shop: string) => void] => {
  const options = assignableShops(shops);
  const valid = (id: string | null | undefined): id is string =>
    !!id && options.some((s) => s.id === id);
  const [chosen, setChosen] = useState<string | null>(() => {
    if (valid(preferred)) return preferred;
    const last = readLast();
    return valid(last) ? last : null;
  });
  const shop = valid(chosen) ? chosen : (options[0]?.id ?? '');
  return [
    shop,
    (next: string) => {
      setChosen(next);
      writeLast(next);
    },
  ];
};
