'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ILedgerEntryView } from '@/services/adventure.service';
import type { ICatalog, IItemView } from '@/lib/itemCatalog';
import {
  ITEM_ROWS_MAX,
  buildItemBody,
  itemFormFromEntry,
  lootOf,
  searchCatalog,
} from '@/lib/adventureGrantForm';
import type { IGrantItemRow } from '@/lib/adventureGrantForm';
import { ITEM_QTY_MAX } from '@/lib/adventureLedger';
import type { ILedgerInput } from '@/lib/adventureLedger';
import { apiCall } from '@/lib/adventureApi';
import type { IGrantParticipant, SaveResult } from '../useAdventureGrant';

const clampQty = (n: number) => Math.min(ITEM_QTY_MAX, Math.max(0, n));

export function useItemEntryForm({
  post,
  only,
  people,
  editing,
  save,
  onSaved,
}: {
  post: number;
  only: string;
  people: IGrantParticipant[];
  editing: ILedgerEntryView | null;
  save: (
    body: ILedgerInput,
    target: ILedgerEntryView | null
  ) => Promise<SaveResult>;
  onSaved: (entry: ILedgerEntryView, dropped: string[]) => void;
}) {
  const known = new Set(people.map((p) => p.id));
  const [initial] = useState(() =>
    editing ? itemFormFromEntry(editing) : null
  );
  const [selected, setSelected] = useState<string[]>(() => {
    if (initial) return initial.selected.filter((id) => known.has(id));
    const mine = people.find((p) => p.id === only && !p.blocked);
    return mine ? [mine.id] : people.filter((p) => !p.blocked).map((p) => p.id);
  });
  const [rows, setRows] = useState<IGrantItemRow[]>(initial?.rows ?? []);
  const [gil, setGil] = useState<Record<string, string>>(initial?.gil ?? {});
  const [reason, setReason] = useState(editing?.reason ?? '');
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // The catalog (items and category banners), read once.
  const [catalog, setCatalog] = useState<ICatalog | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void apiCall<ICatalog>('/api/items').then((res) => {
      if (!active) return;
      if (res.ok && res.data) setCatalog(res.data);
      else setCatalogFailed(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const [query, setQuery] = useState('');
  const [categoryKey, setCategoryKey] = useState('');
  const [tiers, setTiers] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);

  const marked = people.filter((p) => selected.includes(p.id) && !p.blocked);
  const atLimit = rows.length >= ITEM_ROWS_MAX;

  const itemsById = useMemo(
    () =>
      new Map<string, IItemView>((catalog?.items ?? []).map((i) => [i._id, i])),
    [catalog]
  );
  const categoryName = (key: string) =>
    catalog?.categories.find((c) => c.key === key)?.name ?? key;
  const bannerOf = (categoryId: string) =>
    catalog?.categories.find((c) => c._id === categoryId)?.banner ?? null;

  // Categories that still have something to hand out.
  const categories = useMemo(() => {
    const keys = new Set(
      (catalog?.items ?? [])
        .filter((i) => i.kind !== 'service')
        .map((i) => i.categoryKey)
    );
    return (catalog?.categories ?? [])
      .filter((c) => keys.has(c.key))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [catalog]);

  const hasCriteria =
    query.trim() !== '' || categoryKey !== '' || tiers.length > 0;
  const found = useMemo(
    () =>
      open && hasCriteria && catalog
        ? searchCatalog(catalog.items, { query, categoryKey, tiers })
        : { list: [] as IItemView[], total: 0 },
    [open, hasCriteria, catalog, query, categoryKey, tiers]
  );
  const taken = (id: string) => rows.some((r) => r.itemId === id);

  const addItem = (item: IItemView) => {
    if (atLimit || taken(item._id)) return;
    const qty: Record<string, number> = {};
    for (const p of marked) qty[p.id] = 1;
    setRows((prev) => [...prev, { itemId: item._id, name: item.name, qty }]);
    setQuery('');
    setOpen(false);
    setHi(0);
  };

  const setQty = (itemId: string, personId: string, n: number) =>
    setRows((prev) =>
      prev.map((r) =>
        r.itemId === itemId
          ? { ...r, qty: { ...r.qty, [personId]: clampQty(n) } }
          : r
      )
    );

  /** Repeats the first marked person's quantity in the whole line. */
  const copyQty = (itemId: string) =>
    setRows((prev) =>
      prev.map((r) => {
        if (r.itemId !== itemId) return r;
        const from = marked.find((p) => (r.qty[p.id] ?? 0) > 0);
        if (!from) return r;
        const qty = { ...r.qty };
        for (const p of marked) qty[p.id] = r.qty[from.id];
        return { ...r, qty };
      })
    );

  const copyGil = () => {
    const from = marked.find((p) => (gil[p.id] ?? '').trim() !== '');
    if (!from) return;
    setGil((prev) => {
      const next = { ...prev };
      for (const p of marked) next[p.id] = prev[from.id];
      return next;
    });
  };

  const toggle = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const built = buildItemBody({
    people: marked,
    rows,
    gil,
    reason,
    forumPostId: editing ? undefined : post,
  });
  const loot = (id: string) => lootOf(id, rows, gil);
  const gilTotal = marked.reduce((sum, p) => sum + loot(p.id).gil, 0);
  const itemTotal = marked.reduce(
    (sum, p) => sum + loot(p.id).items.reduce((s, i) => s + i.qty, 0),
    0
  );
  // Marked people who will not appear in the entry (nothing to receive).
  const droppedIds = built.ok
    ? built.dropped
    : marked
        .filter((p) => {
          const l = loot(p.id);
          return !l.items.length && l.gil === 0;
        })
        .map((p) => p.id);

  const submit = async () => {
    setAttempted(true);
    setError('');
    if (!built.ok) return;
    const droppedNames = built.dropped.map(
      (id) => people.find((p) => p.id === id)?.name ?? ''
    );
    setSaving(true);
    const res = await save(built.value, editing);
    setSaving(false);
    if (res.ok) onSaved(res.entry, droppedNames);
    else setError(res.error);
  };

  return {
    selected,
    toggle,
    selectAll: () =>
      setSelected(people.filter((p) => !p.blocked).map((p) => p.id)),
    selectNone: () => setSelected([]),
    marked,
    rows,
    atLimit,
    gil,
    setGil: (id: string, text: string) =>
      setGil((prev) => ({ ...prev, [id]: text })),
    copyGil,
    reason,
    setReason,
    catalog,
    catalogFailed,
    itemsById,
    categoryName,
    bannerOf,
    categories,
    query,
    setQuery: (text: string) => {
      setQuery(text);
      setOpen(true);
      setHi(0);
    },
    categoryKey,
    setCategoryKey: (key: string) => {
      setCategoryKey(key);
      setOpen(true);
      setHi(0);
    },
    tiers,
    toggleTier: (tier: string) => {
      setTiers((prev) =>
        prev.includes(tier) ? prev.filter((t) => t !== tier) : [...prev, tier]
      );
      setOpen(true);
      setHi(0);
    },
    open,
    setOpen,
    hi,
    setHi,
    found,
    hasCriteria,
    taken,
    addItem,
    removeRow: (itemId: string) =>
      setRows((prev) => prev.filter((r) => r.itemId !== itemId)),
    setQty,
    copyQty,
    loot,
    gilTotal,
    itemTotal,
    droppedIds,
    built,
    attempted,
    saving,
    error,
    submit,
  };
}
