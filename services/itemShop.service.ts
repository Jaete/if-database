import ItemShopModel from '../db/itemShops/itemShops';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import type { IItemShopDoc } from '../db/itemShops/itemShop.d';
import {
  BUILTIN_SHOP_IDS,
  BUILTIN_SHOP_VIEWS,
  ItemInputError,
  type IShopView,
} from '../lib/itemCatalog';
import { ItemConflictError } from './itemCatalog.service';
import { slugify } from './itemTopic.service';

/** Slug da seção: acento removido, minúsculo, hífens; prefixo "shop-". */
function shopSlug(name: string): string {
  const base = slugify(name).slice(0, 50) || 'secao';
  return `shop-${base}`;
}

/** Verifica colisão com fixas e existentes; adiciona sufixo se necessário. */
async function freeShopKey(name: string): Promise<string> {
  const base = shopSlug(name);
  if (BUILTIN_SHOP_IDS.has(base)) {
    return freeShopKey(`${name}-personalizado`);
  }
  for (let n = 1; n < 1000; n += 1) {
    const key = n === 1 ? base : `${base}-${n}`;
    if (BUILTIN_SHOP_IDS.has(key)) continue;
    const existing = await ItemShopModel.exists({ key });
    if (!existing) return key;
  }
  throw new ItemConflictError(
    'Já existem seções demais com esse nome.',
    'shop-exists'
  );
}

export async function getAllCustomShops(): Promise<IItemShopDoc[]> {
  return ItemShopModel.find()
    .sort({ order: 1, name: 1 })
    .lean<IItemShopDoc[]>();
}

/** Built-in sections + all custom sections from DB, as IShopView[]. */
export async function getAllShopViews(): Promise<IShopView[]> {
  const docs = await getAllCustomShops();
  return [
    ...BUILTIN_SHOP_VIEWS,
    ...docs.map((d): IShopView => ({
      id: d.key,
      name: d.name,
      label: d.label,
      custom: true,
    })),
  ];
}

export async function createCustomShop(name: string): Promise<IItemShopDoc> {
  const trimmed = name.trim();
  if (!trimmed) throw new ItemInputError('Dê um nome à seção.');
  if (trimmed.length > 60)
    throw new ItemInputError('O nome da seção passa de 60 caracteres.');
  const key = await freeShopKey(trimmed);
  const label = trimmed;
  const count = await ItemShopModel.countDocuments();
  return ItemShopModel.create({ key, name: trimmed, label, order: count });
}

export async function renameCustomShop(
  key: string,
  name: string
): Promise<IItemShopDoc | null> {
  const trimmed = name.trim();
  if (!trimmed) throw new ItemInputError('Dê um nome à seção.');
  if (trimmed.length > 60)
    throw new ItemInputError('O nome da seção passa de 60 caracteres.');
  const updated = await ItemShopModel.findOneAndUpdate(
    { key },
    { $set: { name: trimmed, label: trimmed } },
    { new: true }
  ).lean<IItemShopDoc>();
  return updated ?? null;
}

export async function deleteCustomShop(key: string): Promise<boolean> {
  const shop = await ItemShopModel.findOne({ key }).lean<IItemShopDoc>();
  if (!shop) return false;
  const inUse = await ItemCategoryModel.countDocuments({ shop: key });
  if (inUse > 0) {
    throw new ItemConflictError(
      `Esta seção ainda tem ${inUse === 1 ? '1 categoria' : `${inUse} categorias`}. Mova-as para outra seção antes de excluir.`,
      'shop-in-use',
      409,
      { categories: inUse }
    );
  }
  const result = await ItemShopModel.deleteOne({ key });
  return result.deletedCount > 0;
}
