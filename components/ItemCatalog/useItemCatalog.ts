'use client';

import { useEffect, useRef, useState } from 'react';
import {
  EMPTY_FILTERS,
  activeFilterChips,
  matchesFilters,
  shopIdOf,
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
  // Staff vê as lojas do fórum na régua mesmo vazias (atalho de importar).
  canEdit?: boolean;
}

const shopRank = (shops: ICatalog['shops'], category: ICategoryView) =>
  shops.findIndex(
    (shop) => shop.id === shopOf(shopIdOf(category, shops), shops).id
  );

export const useItemCatalog = ({
  initial,
  initialItem,
  canEdit = false,
}: IOptions) => {
  const [catalog, setCatalog] = useState<ICatalog>(initial);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<CatalogTab>('items');
  const [filters, setFilters] = useState<IItemFilters>(EMPTY_FILTERS);
  const [effectQuery, setEffectQuery] = useState('');
  const [effectScope, setEffectScope] = useState<string | null>(null);

  const [detail, setDetail] = useState<string | null>(initialItem ?? null);
  // `null` no slug/chave = criação.
  const [itemEditor, setItemEditor] = useState<{
    slug: string | null;
    // Categoria já escolhida (o "Adicionar item" de uma categoria vazia).
    categoryId?: string;
  } | null>(null);
  const [effectEditor, setEffectEditor] = useState<{
    key: string | null;
  } | null>(null);
  const [categoryEditor, setCategoryEditor] = useState<string | null>(null);
  // Construtor de categoria nova; `shop` já vem escolhido pelo atalho da loja.
  const [newCategory, setNewCategory] = useState<{
    shop: string | null;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  // Loja que a importação abre marcada (o atalho de uma loja vazia).
  const [importShop, setImportShop] = useState<string | null>(null);
  // Importação por planilha: o modo e, no atalho da categoria, a categoria.
  const [csvImport, setCsvImport] = useState<{
    mode: 'single' | 'many';
    categoryKey: string | null;
  } | null>(null);
  const [bbcodeImport, setBbcodeImport] = useState(false);
  const [shopManager, setShopManager] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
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
      shopRank(catalog.shops, a) - shopRank(catalog.shops, b) ||
      a.name.localeCompare(b.name, 'pt-BR')
  );
  // Só filtros de loja e categoria deixam uma categoria vazia à vista: busca,
  // tier, preço e efeito procuram itens.
  const onlyPlace =
    !filters.query.trim() &&
    !filters.tiers.length &&
    filters.priceMin === null &&
    filters.priceMax === null &&
    !filters.hasEffect;
  const groups: IGroup[] = orderedCategories
    .map((category) => {
      const all = catalog.items.filter((i) => i.categoryId === category._id);
      return {
        category,
        all,
        items: all.filter((i) =>
          matchesFilters(i, filters, categoryById, catalog.shops)
        ),
      };
    })
    .filter(
      (g) =>
        g.items.length > 0 ||
        // A categoria nova do app ainda sem item (só a staff a recebe).
        (g.all.length === 0 &&
          !!g.category.isApp &&
          onlyPlace &&
          (!filters.shop ||
            shopIdOf(g.category, catalog.shops) === filters.shop) &&
          (!filters.category || filters.category === g.category._id))
    );
  const visibleCount = groups.reduce((n, g) => n + g.items.length, 0);

  const shopCounts = catalog.shops
    .map((shop) => ({
      ...shop,
      count: catalog.items.filter((i) => {
        const owner = categoryById.get(i.categoryId);
        return (owner ? shopIdOf(owner, catalog.shops) : i.shop) === shop.id;
      }).length,
      categories: orderedCategories
        .filter((c) => shopIdOf(c, catalog.shops) === shop.id)
        .map((c) => {
          const count = catalog.items.filter(
            (i) => i.categoryId === c._id
          ).length;
          return {
            id: c._id,
            name: c.name,
            count,
            isNew: !!c.isApp && count === 0,
          };
        }),
      // Vazias só aparecem para a staff (depois de um wipe, é pela régua que ela
      // chega ao atalho de importar); seção da staff some vazia para todos.
      custom: shop.custom,
    }))
    .filter(
      (shop) =>
        shop.count > 0 ||
        shop.categories.length > 0 ||
        (canEdit && !shop.custom)
    );

  const chips = activeFilterChips(filters, categoryById, catalog.shops);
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

  const openImport = (shop?: string) => {
    setImportShop(shop ?? null);
    setImporting(true);
  };
  const closeImport = () => {
    setImporting(false);
    setImportShop(null);
  };

  const openCsvImport = (mode: 'single' | 'many', categoryKey?: string) =>
    setCsvImport({ mode, categoryKey: categoryKey ?? null });
  const closeCsvImport = () => setCsvImport(null);

  const openBbcodeImport = () => setBbcodeImport(true);
  const closeBbcodeImport = () => setBbcodeImport(false);

  /** "Abrir" na conclusão da importação: fecha o modal e vai à categoria. */
  const openCategoryByKey = (key: string) => {
    closeImport();
    closeCsvImport();
    closeBbcodeImport();
    const found = catalog.categories.find((c) => c.key === key);
    if (!found) return;
    setTab('items');
    setFilters({
      ...EMPTY_FILTERS,
      shop: shopIdOf(found),
      category: found._id,
    });
  };

  /** Fecha a importação e abre o construtor de colunas da categoria. */
  const editCategoryByKey = (key: string) => {
    closeImport();
    setCategoryEditor(key);
  };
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

  const toggleChecked = (slugs: string[], on: boolean) =>
    setChecked((current) => {
      const rest = current.filter((s) => !slugs.includes(s));
      return on ? [...rest, ...slugs] : rest;
    });
  const clearChecked = () => setChecked([]);

  const onSaved = async (message: string) => {
    await reload();
    showToast(message);
  };

  /** Categoria excluída: relê o catálogo e sai do filtro que a apontava. */
  const onCategoryDeleted = async (category: ICategoryView) => {
    await reload();
    setFilters((current) =>
      current.category === category._id
        ? { ...current, category: null }
        : current
    );
    showToast(`Categoria “${category.name}” excluída.`);
  };

  /** Categoria criada: relê o catálogo e abre direto nela, na loja escolhida. */
  const onCategoryCreated = async (created: {
    _id: string;
    shop: string;
    name: string;
  }) => {
    await reload();
    setTab('items');
    setFilters({ ...EMPTY_FILTERS, shop: created.shop, category: created._id });
    showToast(
      `Categoria “${created.name}” criada em ${shopOf(created.shop, catalog.shops).label}.`
    );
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
    orderedCategories,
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
    newCategory,
    setNewCategory,
    onCategoryCreated,
    onCategoryDeleted,
    importing,
    importShop,
    openImport,
    closeImport,
    csvImport,
    openCsvImport,
    closeCsvImport,
    bbcodeImport,
    openBbcodeImport,
    closeBbcodeImport,
    shopManager,
    openShopManager: () => setShopManager(true),
    closeShopManager: () => setShopManager(false),
    openCategoryByKey,
    editCategoryByKey,
    deleting,
    checked,
    toggleChecked,
    clearChecked,
    setDeleting,
    confirmDelete,
    toast,
    showToast,
    onSaved,
    reload,
  };
};
