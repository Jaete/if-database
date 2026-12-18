import { Types } from 'mongoose';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import type { IItemCategoryDoc } from '../db/itemCategories/itemCategory.d';
import { releaseToForum, stripProtected, updateCurated } from './itemCuration';

export async function getAllItemCategories(topic?: string) {
  return ItemCategoryModel.find(topic ? { topic } : {})
    .select('-__v')
    .sort({ topic: 1, name: 1 })
    .lean<IItemCategoryDoc[]>();
}

export async function getItemCategoryById(id: string) {
  if (!Types.ObjectId.isValid(id)) return null;
  return ItemCategoryModel.findById(id).select('-__v').lean<IItemCategoryDoc>();
}

export async function getItemCategoryByKey(key: string) {
  return ItemCategoryModel.findOne({ key })
    .select('-__v')
    .lean<IItemCategoryDoc>();
}

/** Categoria criada no app: a reimportação não a toca. */
export async function createItemCategory(
  data: Pick<IItemCategoryDoc, 'name' | 'slug' | 'kind'> &
    Partial<IItemCategoryDoc>
) {
  const key = data.key ?? `app:${data.slug}`;
  return ItemCategoryModel.create({
    ...stripProtected(data as unknown as Record<string, unknown>),
    key,
    topic: 'app',
    source: { source: 'app', topic: 'app', post: null, key },
    curatedFields: [],
    offShop: false,
  });
}

export async function updateItemCategory(
  key: string,
  data: Partial<IItemCategoryDoc>,
  // Edição otimista: só grava se `updatedAt` ainda for este.
  expectedUpdatedAt?: Date
) {
  return updateCurated(
    ItemCategoryModel,
    expectedUpdatedAt ? { key, updatedAt: expectedUpdatedAt } : { key },
    stripProtected(data as Record<string, unknown>)
  );
}

/** Devolve `field` ao fórum: a próxima importação volta a atualizá-lo. */
export async function releaseItemCategoryField(key: string, field: string) {
  return releaseToForum(ItemCategoryModel, { key }, field);
}

/** Só categorias do app, e só vazias: o do fórum sai da loja na reimportação. */
export async function deleteItemCategory(key: string) {
  const { default: ItemModel } = await import('../db/items/items');
  const category = await ItemCategoryModel.findOne({
    key,
    'source.source': 'app',
  });
  if (!category) return false;
  if (await ItemModel.exists({ categoryId: category._id })) return false;
  await category.deleteOne();
  return true;
}
