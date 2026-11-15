'use client';

import { useEffect, useState } from 'react';
import type { ItemSlot } from '@/db/items/item.d';
import type { ICatalog, ICategoryView, IItemView } from '@/lib/itemCatalog';
import {
  MAX_CUSTOM_NAME,
  SLOT_KEYS,
  addToInventory,
  copyLabel,
  copyTitle,
  fitsSlot,
  isEquippable,
  packOf,
  planEquip,
  readSlot,
  ruleLine,
  slotLabel,
  snapshotFromCatalog,
  twoHandedHolder,
  type ISlotCopy,
} from '@/lib/sheetItems';
import { sheetSounds } from '@/lib/sheetSounds';
import { loadItemCatalog } from '../catalogs';
import { useEditing } from '../EditingContext';
import { useEquipmentDraft } from '../useEquipmentDraft';
import type {
  ICatalogScreen,
  ItemRequest,
  ITrayInfo,
} from '../CatalogLayer/types';

/** O que entra no inventário pelo catálogo: tudo, menos o que se equipa e o serviço. */
const fitsInventory = (item: IItemView): boolean =>
  item.kind !== 'service' &&
  (item.kind === 'grimoire' ||
    (item.slots.length === 0 &&
      item.kind !== 'weapon' &&
      item.kind !== 'armor' &&
      item.kind !== 'shield'));

export interface IPickCategory {
  key: string;
  name: string;
  count: number;
}

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Estado da camada de escolha de itens: o catálogo, a categoria, os filtros, a
 * escolha em andamento e a bandeja. Nada aqui grava no servidor; aplicar
 * chama `setField` do rascunho, e a SaveBar segue sendo o único salvamento.
 */
export const useItemLayerState = (
  request: ItemRequest,
  onClose: () => void
) => {
  const { value, setField } = useEditing();
  const { slots, inventory } = useEquipmentDraft();
  const playerName = String(value('name') ?? '');
  const slot: ItemSlot | null =
    request.kind === 'item-slot' ? request.slot : null;

  const [catalog, setCatalog] = useState<ICatalog | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    loadItemCatalog()
      .then((loaded) => active && setCatalog(loaded))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const [categoryKey, setCategoryKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [tier, setTier] = useState<string | null>(null);
  const [pickId, setPickId] = useState<string | null>(null);
  const [refine, setRefine] = useState(0);
  const [custom, setCustom] = useState('');
  const [keep, setKeep] = useState(true);
  const [detailId, setDetailId] = useState<string | null>(null);
  // Inventário: quantidade a entrar de cada item, por `_id`.
  const [picks, setPicks] = useState<Record<string, number>>({});

  // ── O que cabe aqui ─────────────────────────────────────────────────────
  const eligible: IItemView[] = catalog
    ? catalog.items.filter((item) =>
        slot
          ? item.kind !== 'service' && fitsSlot(item, slot)
          : fitsInventory(item)
      )
    : [];

  const categories: IPickCategory[] = [];
  if (catalog) {
    const order = new Map<string, ICategoryView>(
      catalog.categories.map((c) => [c.key, c])
    );
    const counts = new Map<string, number>();
    for (const item of eligible) {
      counts.set(item.categoryKey, (counts.get(item.categoryKey) ?? 0) + 1);
    }
    const sorted = [...counts.keys()].sort((a, b) => {
      const ca = order.get(a);
      const cb = order.get(b);
      return (
        (ca?.topic ?? '').localeCompare(cb?.topic ?? '') ||
        (ca?.name ?? a).localeCompare(cb?.name ?? b)
      );
    });
    for (const key of sorted) {
      categories.push({
        key,
        name: order.get(key)?.name ?? key,
        count: counts.get(key) ?? 0,
      });
    }
  }

  const current = slot ? readSlot(slots[slot]) : null;
  const preferred =
    current?.kind === 'copy' ? current.copy.snapshot.categoryKey : null;
  const activeKey =
    categoryKey && categories.some((c) => c.key === categoryKey)
      ? categoryKey
      : preferred && categories.some((c) => c.key === preferred)
        ? preferred
        : (categories[0]?.key ?? null);
  const activeCategory = categories.find((c) => c.key === activeKey) ?? null;

  const needle = normalize(query.trim());
  const list = eligible.filter(
    (item) =>
      item.categoryKey === activeKey &&
      (!needle || normalize(item.name).includes(needle)) &&
      (!tier || item.tier === tier)
  );

  const byId = (id: string | null) =>
    id ? catalog?.items.find((item) => item._id === id) : undefined;

  // ── A escolha e a bandeja ───────────────────────────────────────────────
  const pickItem = byId(pickId);
  const copy: ISlotCopy | null =
    slot && pickItem && catalog
      ? {
          itemId: pickItem._id,
          snapshot: snapshotFromCatalog(catalog, pickItem),
          refine: isEquippable(pickItem) ? refine : 0,
          ...(custom.trim()
            ? { customName: custom.trim().slice(0, MAX_CUSTOM_NAME) }
            : {}),
        }
      : null;
  const plan = slot && copy ? planEquip(slots, slot, copy) : null;
  const holder = slot === 'offhand' ? twoHandedHolder(slots) : null;

  const same =
    !!copy &&
    current?.kind === 'copy' &&
    current.copy.itemId === copy.itemId &&
    current.copy.refine === copy.refine &&
    (current.copy.customName ?? '') === (copy.customName ?? '');

  const before = !slot
    ? ''
    : current?.kind === 'copy'
      ? copyLabel(current.copy)
      : current?.kind === 'legacy'
        ? current.name
        : holder
          ? `ocupada por ${copyTitle(holder)}`
          : 'vazio';

  const leavingCopies = (plan?.leaving ?? []).filter((l) => l.copy);

  const slotTray = (): ITrayInfo => {
    const base: ITrayInfo = {
      before,
      after: '',
      gains: [],
      removes: [],
      warnings: [],
      changed: false,
      canApply: false,
      applyLabel: 'Aplicar à ficha',
      confirmRemoval: false,
    };
    if (!slot || !copy || !plan) return base;
    const rule = ruleLine(copy.snapshot, copy.refine);
    return {
      ...base,
      after: copyLabel(copy),
      gains: [
        {
          text: copyLabel(copy),
          hint: `${slotLabel(slot)}${rule ? ` · ${rule}` : ''}`,
        },
        ...(copy.snapshot.twoHanded
          ? [
              {
                text: 'Mão secundária',
                hint: `ocupada por ${copyTitle(copy)}`,
              },
            ]
          : []),
      ],
      removes: plan.leaving.map((l) => ({
        text: l.label,
        hint: `${slotLabel(l.from)}${
          l.copy ? '' : ' · texto da ficha antiga, não vai para o inventário'
        }`,
      })),
      warnings: plan.warnings,
      changed: true,
      canApply: !same,
    };
  };

  const have = (itemId: string) =>
    inventory
      .filter((l) => l.itemId === itemId && !l.refine && !l.customName)
      .reduce((sum, l) => sum + l.qty, 0);

  const inventoryTray = (): ITrayInfo => {
    const entries = Object.entries(picks).filter(([, qty]) => qty > 0);
    return {
      before: '',
      after: '',
      gains: entries.flatMap(([id, qty]) => {
        const item = byId(id);
        if (!item) return [];
        const pack = packOf(item);
        const packs = pack > 1 ? qty / pack : 0;
        const had = have(id);
        const parts = [
          pack > 1 ? `${packs} ${packs === 1 ? 'pacote' : 'pacotes'}` : '',
          had ? `${had} → ${had + qty}` : 'novo',
        ].filter(Boolean);
        return [{ text: `${item.name} ×${qty}`, hint: parts.join(' · ') }];
      }),
      removes: [],
      warnings: [],
      changed: entries.length > 0,
      canApply: entries.length > 0,
      applyLabel: 'Aplicar à ficha',
      confirmRemoval: false,
    };
  };

  const tray = slot ? slotTray() : inventoryTray();

  const pick = (id: string) => {
    sheetSounds.play('quill');
    setPickId(id);
    setDetailId(null);
    const item = byId(id);
    if (item && !isEquippable(item)) setRefine(0);
  };

  const changePick = (id: string, delta: number) => {
    sheetSounds.play('quill');
    setPicks((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) + delta);
      return { ...prev, [id]: next };
    });
  };

  const undo = () => {
    sheetSounds.play('crumple');
    setPickId(null);
    setRefine(0);
    setCustom('');
    setPicks({});
  };

  const apply = () => {
    sheetSounds.play('stampLight');
    if (slot && plan && copy) {
      for (const key of SLOT_KEYS) {
        const next = plan.equipment[key] ?? null;
        if (JSON.stringify(next) !== JSON.stringify(slots[key] ?? null)) {
          setField(`equipment.${key}`, next);
        }
      }
      if (keep && leavingCopies.length > 0) {
        let lines = inventory;
        for (const { copy: out } of leavingCopies) {
          if (!out) continue;
          lines = addToInventory(lines, {
            itemId: out.itemId,
            snapshot: out.snapshot,
            qty: 1,
            refine: out.refine,
            customName: out.customName,
          });
        }
        setField('equipment.inventory', lines);
      }
    } else if (!slot && catalog) {
      let lines = inventory;
      for (const [id, qty] of Object.entries(picks)) {
        const item = byId(id);
        if (!item || qty <= 0) continue;
        lines = addToInventory(lines, {
          itemId: item._id,
          snapshot: snapshotFromCatalog(catalog, item),
          qty,
        });
      }
      setField('equipment.inventory', lines);
    }
    onClose();
  };

  const stack: ICatalogScreen[] = [
    { id: 'root', label: 'Equipamento' },
    { id: 'top', label: slot ? slotLabel(slot) : 'Inventário' },
  ];

  return {
    title: slot ? slotLabel(slot) : 'Inventário',
    slot,
    playerName,
    stack,
    failed,
    loading: !catalog && !failed,
    categories,
    activeKey,
    activeCategory,
    setCategoryKey: (key: string) => {
      setCategoryKey(key);
      setQuery('');
      setDetailId(null);
    },
    query,
    setQuery,
    tier,
    toggleTier: (next: string) => setTier((t) => (t === next ? null : next)),
    list,
    catalog,
    current,
    holder,
    pickId,
    pick,
    refine,
    setRefine,
    custom,
    setCustom,
    keep,
    setKeep,
    canKeep: leavingCopies.length > 0,
    copy,
    picks,
    changePick,
    have,
    detailItem: byId(detailId),
    openDetail: (id: string) => setDetailId(id),
    closeDetail: () => setDetailId(null),
    hasDetail: detailId !== null,
    tray,
    undo,
    apply,
  };
};
