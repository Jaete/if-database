import { Types, type ClientSession } from 'mongoose';
import ItemModel from '../db/items/items';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import ItemEffectModel from '../db/itemEffects/itemEffects';
import type { IItemDoc } from '../db/items/item.d';
import type { IItemEffectDef } from '../db/itemEffects/itemEffect.d';
import { toItemView } from '../lib/itemCatalog';
import {
  EquipmentError,
  buildSnapshot,
  collectItemIds,
  isCopy,
  readInventory,
  sanitizeEquipment,
  SLOT_KEYS,
  type IItemSnapshot,
  type INamedEffect,
} from '../lib/sheetItems';
import { PlayerSheetError } from './playerSheetLinks.service';

/**
 * Itens na ficha do jogador, do lado do servidor: o retrato de cada cópia sai
 * do catálogo aqui (o cliente nunca o dita) e o que chega em `equipment` é
 * conferido por `sanitizeEquipment` (lib/sheetItems.ts).
 *
 * Sem 'use server' de propósito, como playerSheetLinks.service: exporta o que
 * só outros serviços chamam.
 */

type Raw = Record<string, unknown>;

/** Retratos dos itens do catálogo, por `_id`. Quem não existe fica de fora. */
export async function loadSnapshots(
  ids: string[],
  /** Reads inside a transaction (services/sheetPurchase.service.ts). */
  session: ClientSession | null = null
): Promise<Map<string, IItemSnapshot>> {
  const valid = ids.filter((id) => Types.ObjectId.isValid(id));
  if (valid.length === 0) return new Map();
  const items = await ItemModel.find({ _id: { $in: valid } })
    .select('-__v')
    .session(session)
    .lean<IItemDoc[]>();

  const categoryIds = [...new Set(items.map((i) => String(i.categoryId)))];
  const categories = await ItemCategoryModel.find({ _id: { $in: categoryIds } })
    .select('banner')
    .session(session)
    .lean<{ _id: unknown; banner?: string | null }[]>();
  const banners = new Map(
    categories.map((c) => [String(c._id), c.banner ?? null])
  );

  const keys = [
    ...new Set(
      items.flatMap((i) =>
        i.effects.flatMap((e) =>
          e.type === 'ref' && e.effectId ? [e.effectId] : []
        )
      )
    ),
  ];
  const defs = keys.length
    ? await ItemEffectModel.find({ key: { $in: keys } })
        .select('key scope name description mechanics')
        .session(session)
        .lean<IItemEffectDef[]>()
    : [];
  const byKey = new Map(defs.map((d) => [d.key, d]));

  const out = new Map<string, IItemSnapshot>();
  for (const doc of items) {
    const named: INamedEffect[] = doc.effects.flatMap((e) => {
      if (e.type !== 'ref' || !e.effectId) return [];
      const def = byKey.get(e.effectId);
      return def
        ? [
            {
              key: def.key,
              scope: def.scope,
              name: def.name,
              description: def.description,
              mechanics: [...(def.mechanics ?? [])],
            },
          ]
        : [];
    });
    out.set(
      String(doc._id),
      buildSnapshot(
        toItemView(doc as unknown as Raw, false),
        banners.get(String(doc.categoryId)) ?? null,
        named
      )
    );
  }
  return out;
}

/**
 * Confere e normaliza `equipment` antes de gravar. Altera `update`. Sem
 * `equipment` no corpo, não faz nada. `stored` é o `equipment` de hoje. Ao criar
 * (`creating`), o texto dos espaços vindo da importação do fórum é aceito.
 */
export async function prepareEquipmentWrite(
  stored: unknown,
  update: Record<string, unknown>,
  options: { creating?: boolean } = {}
): Promise<void> {
  if (!('equipment' in update)) return;
  const incoming = update.equipment;
  if (incoming === null || incoming === undefined) return;
  if (typeof incoming !== 'object' || Array.isArray(incoming)) {
    throw new PlayerSheetError('Equipamento inválido.');
  }
  const before = stored && typeof stored === 'object' ? (stored as Raw) : null;
  // O Mongoose troca o objeto inteiro: o corpo parcial não pode zerar o resto.
  // Chave ausente mantém o guardado; `null` explícito remove.
  const merged: Raw = { ...(before ?? {}) };
  for (const [key, value] of Object.entries(incoming as Raw)) {
    const keep = key === 'inventory' || SLOT_KEYS.includes(key as never);
    if (value === null && !keep) delete merged[key];
    else merged[key] = value;
  }
  try {
    const catalog = await loadSnapshots(collectItemIds(merged));
    update.equipment = sanitizeEquipment(merged, before, catalog, {
      allowLegacyText: options.creating,
    });
  } catch (error) {
    if (error instanceof EquipmentError) {
      throw new PlayerSheetError(error.message);
    }
    throw error;
  }
}

/**
 * Os `itemId` de cópias da ficha que já não existem no catálogo (ou saíram da
 * loja). Derivado na leitura: só a marca "fora do catálogo"; a cópia segue
 * completa.
 */
export async function goneItemIds(equipment: unknown): Promise<string[]> {
  if (!equipment || typeof equipment !== 'object') return [];
  const eq = equipment as Raw;
  const ids = new Set<string>();
  for (const slot of SLOT_KEYS) {
    const raw = eq[slot];
    if (isCopy(raw) && Types.ObjectId.isValid(raw.itemId)) ids.add(raw.itemId);
  }
  for (const line of readInventory(eq.inventory)) {
    if (Types.ObjectId.isValid(line.itemId)) ids.add(line.itemId);
  }
  if (ids.size === 0) return [];
  const present = await ItemModel.find({
    _id: { $in: [...ids] },
    offShop: { $ne: true },
  })
    .select('_id')
    .lean<{ _id: unknown }[]>();
  const here = new Set(present.map((p) => String(p._id)));
  return [...ids].filter((id) => !here.has(id));
}
