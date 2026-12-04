'use client';

import { useEffect, useRef, useState } from 'react';
import {
  EMPTY_FILTERS,
  SHOPS,
  activeFilterChips,
  matchesFilters,
  shopOf,
  type ICatalog,
  type ICategoryView,
  type IItemFilters,
  type IItemView,
} from '@/lib/itemCatalog';
import { api, itemUrl } from './api';

export type CatalogTab = 'items' | 'effects';

export interface IGroup {
  category: ICategoryView;
  // Os itens da categoria que passam nos filtros.
  items: IItemView[];
  // Todos os da categoria: decidem quais colunas a tabela mostra.
  all: IItemView[];
}

interface IOptions {
  initial: ICatalog;
  initialItem?: string;
}

const shopRank = (topic: string) =>
  SHOPS.findIndex((shop) => shop.id === shopOf(topic).id);

export const useItemCatalog = ({ initial, initialItem }: IOptions) => {
  const [catalog, setCatalog] = useState<ICatalog>(initial);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<CatalogTab>('items');
  const [filters, setFilters] = useState<IItemFilters>(EMPTY_FILTERS);
  const [effectQuery, setEffectQuery] = useState('');
  const [effectScope, setEffectScope] = useState<string | null>(null);

  const [detail, setDetail] = useState<string | null>(initialItem ?? null);
  // `null` no slug/chave = criação.
  const [itemEditor, setItemEditor] = useState<{ slug: string | null } | null>(
    null
  );
  const [effectEditor, setEffectEditor] = useState<{
    key: string | null;
  } | null>(null);
  const [categoryEditor, setCategoryEditor] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };

  /** Relê o catálogo (depois de salvar, excluir ou importar). */
  const reload = async () => {
    setLoading(true);
    setLoadError(null);
    const res = await api<ICatalog>('GET', '/api/items');
    setLoading(false);
    if (res.ok) setCatalog(res.data);
    else setLoadError(res.error);
  };

  const categoryById = new Map(catalog.categories.map((c) => [c._id, c]));
  const effectByKey = new Map(catalog.effects.map((e) => [e.key, e]));

  const orderedCategories = [...catalog.categories].sort(
    (a, b) =>
      shopRank(a.topic) - shopRank(b.topic) || a.name.localeCompare(b.name)
  );
  const groups: IGroup[] = orderedCategories
    .map((category) => {
      const all = catalog.items.filter((i) => i.categoryId === category._id);
      return {
        category,
        all,
        items: all.filter((i) => matchesFilters(i, filters, categoryById)),
      };
    })
    .filter((g) => g.items.length > 0);
  const visibleCount = groups.reduce((n, g) => n + g.items.length, 0);

  const shopCounts = SHOPS.map((shop) => ({
    ...shop,
    count: catalog.items.filter(
      (i) => (categoryById.get(i.categoryId)?.topic ?? i.shop) === shop.id
    ).length,
    categories: orderedCategories
      .filter((c) => c.topic === shop.id)
      .map((c) => ({
        id: c._id,
        name: c.name,
        count: catalog.items.filter((i) => i.categoryId === c._id).length,
      })),
  })).filter((shop) => shop.count > 0 || shop.categories.length > 0);

  const chips = activeFilterChips(filters, categoryById);
  // O contador do botão de filtros do celular: tudo menos busca e loja.
  const sheetCount = chips.filter(
    (c) => c.key !== 'query' && c.key !== 'shop'
  ).length;

  const patchFilters = (patch: Partial<IItemFilters>) =>
    setFilters((current) => ({ ...current, ...patch }));

  const clearFilter = (key: keyof IItemFilters) =>
    setFilters((current) => {
      if (key === 'priceMin') {
        return { ...current, priceMin: null, priceMax: null };
      }
      if (key === 'category') return { ...current, category: null };
      if (key === 'shop') return { ...current, shop: null };
      return { ...current, [key]: EMPTY_FILTERS[key] };
    });

  const effectList = catalog.effects.filter((effect) => {
    if (effectScope && effect.scope !== effectScope) return false;
    const query = effectQuery
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim();
    if (!query) return true;
    return `${effect.name} ${effect.description}`
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .includes(query);
  });

  const openItem = (slug: string) => setDetail(slug);
  const detailItem = detail
    ? (catalog.items.find((i) => i.slug === detail) ?? null)
    : null;

  /** Exclui (ou tira da loja) o item confirmado e relê o catálogo. */
  const confirmDelete = async () => {
    const slug = deleting;
    if (!slug) return;
    const item = catalog.items.find((i) => i.slug === slug);
    const res = await api<{ result?: string }>('DELETE', itemUrl(slug));
    setDeleting(null);
    if (!res.ok) {
      showToast(res.error ?? 'Não foi possível excluir.');
      return;
    }
    setDetail(null);
    await reload();
    showToast(
      `${item?.name ?? 'Item'} saiu do catálogo. As fichas que o têm mantêm a cópia.`
    );
  };

  const onSaved = async (message: string) => {
    await reload();
    showToast(message);
  };

  return {
    catalog,
    loading,
    loadError,
    tab,
    setTab,
    filters,
    patchFilters,
    clearFilter,
    clearAll: () => setFilters(EMPTY_FILTERS),
    chips,
    sheetCount,
    groups,
    visibleCount,
    shopCounts,
    categoryById,
    effectByKey,
    effectQuery,
    setEffectQuery,
    effectScope,
    setEffectScope,
    effectList,
    detail,
    detailItem,
    openItem,
    closeDetail: () => setDetail(null),
    itemEditor,
    setItemEditor,
    effectEditor,
    setEffectEditor,
    categoryEditor,
    setCategoryEditor,
    importing,
    setImporting,
    deleting,
    setDeleting,
    confirmDelete,
    toast,
    showToast,
    onSaved,
    reload,
  };
};
