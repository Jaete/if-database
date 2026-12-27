'use client';

import { useEffect, useRef, useState } from 'react';
import { shopIdOf, type ICatalog, type IItemView } from '@/lib/itemCatalog';
import { lockReason } from '@/lib/shopCart';

interface IArgs {
  catalog: ICatalog;
  items: IItemView[];
  gil: number;
  shopOfItem: (categoryId: string, fallback: string) => string;
}

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Which shop, category and filters the buyer is looking through. */
export const useBrowse = ({ catalog, items, gil, shopOfItem }: IArgs) => {
  const [shopId, setShopId] = useState<string | null>(null);
  const [categoryKey, setCategoryKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [tier, setTier] = useState<string | null>(null);
  const [affordable, setAffordable] = useState(false);
  const railRef = useRef<HTMLElement>(null);

  const shops = catalog.shops
    .map((shop) => {
      const categories = catalog.categories
        .filter((c) => shopIdOf(c, catalog.shops) === shop.id)
        .map((c) => ({
          ...c,
          count: items.filter((i) => i.categoryId === c._id).length,
        }))
        .filter((c) => c.count > 0)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      return {
        ...shop,
        categories,
        count: categories.reduce((sum, c) => sum + c.count, 0),
      };
    })
    .filter((shop) => shop.count > 0);

  const shop = shops.find((s) => s.id === shopId) ?? shops[0];
  const category =
    shop?.categories.find((c) => c.key === categoryKey) ?? shop?.categories[0];

  const needle = normalize(query.trim());
  const list = items
    .filter(
      (item) =>
        (needle
          ? normalize(item.name).includes(needle)
          : item.categoryId === category?._id) &&
        (!tier || item.tier === tier) &&
        (!affordable ||
          (!lockReason(item, shopOfItem(item.categoryId, item.shop)) &&
            Number(item.price) <= gil))
    )
    .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));

  // A long rail opens with the current category in sight.
  useEffect(() => {
    const rail = railRef.current;
    const current = rail?.querySelector<HTMLElement>('[aria-current="true"]');
    if (
      rail &&
      current &&
      current.offsetTop + current.offsetHeight > rail.clientHeight
    ) {
      rail.scrollTop = current.offsetTop - rail.clientHeight / 2;
    }
  }, [shop?.id]);

  return {
    shops,
    shop,
    category,
    list,
    railRef,
    searching: !!needle,
    query,
    setQuery,
    tier,
    toggleTier: (next: string) => setTier((t) => (t === next ? null : next)),
    affordable,
    toggleAffordable: () => setAffordable((v) => !v),
    openShop: (id: string) => {
      setShopId(id);
      setCategoryKey(null);
      setQuery('');
    },
    openCategory: (key: string) => {
      const owner = shops.find((s) => s.categories.some((c) => c.key === key));
      if (owner) setShopId(owner.id);
      setCategoryKey(key);
      setQuery('');
    },
  };
};
