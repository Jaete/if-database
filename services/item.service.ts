import ItemModel from '../db/items/items';
import type { IItemDoc } from '../db/items/item.d';
import { shopIdOf } from '../lib/itemCatalog';
import { slugify, type ItemEffect } from './itemTopic.service';
import { getItemEffectsByKeys } from './itemEffect.service';
import { getItemCategoryById } from './itemCategory.service';
import { releaseToForum, stripProtected, updateCurated } from './itemCuration';
import { getAllShopViews } from './itemShop.service';

export interface IItemFilter {
  kind?: string;
  categoryKey?: string;
  shop?: string;
  // Itens que saíram da loja ficam de fora, a menos que se peça.
  includeOffShop?: boolean;
}

export async function getAllItems(filter: IItemFilter = {}) {
  const query: Record<string, unknown> = {};
  if (filter.kind) query.kind = filter.kind;
  if (filter.categoryKey) query.categoryKey = filter.categoryKey;
  if (filter.shop) query.shop = filter.shop;
  if (!filter.includeOffShop) query.offShop = { $ne: true };
  return ItemModel.find(query)
    .select('-__v')
    .sort({ categoryName: 1, price: 1, name: 1 })
    .lean<IItemDoc[]>();
}

export async function getItemBySlug(slug: string) {
  return ItemModel.findOne({ slug }).select('-__v').lean<IItemDoc>();
}

/**
 * Item com os efeitos nomeados resolvidos: cada `ref` ganha o texto do efeito
 * apontado pela chave exata (`effectId`). `null` quando a chave não existe.
 */
export async function getItemWithEffects(slug: string) {
  const item = await getItemBySlug(slug);
  if (!item) return null;
  const keys = item.effects.flatMap((e) =>
    e.type === 'ref' && e.effectId ? [e.effectId] : []
  );
  const defs = await getItemEffectsByKeys(keys);
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const effects = item.effects.map((effect: ItemEffect) => ({
    effect,
    resolved:
      effect.type === 'ref' && effect.effectId
        ? (byKey.get(effect.effectId) ?? null)
        : null,
  }));
  return { item, effects };
}

/** Item criado no app: origem `app`, a reimportação não o toca. */
export async function createItem(
  data: Pick<IItemDoc, 'name' | 'kind' | 'categoryId'> & Partial<IItemDoc>
) {
  const category = await getItemCategoryById(String(data.categoryId));
  if (!category) {
    throw new Error(`Categoria não encontrada: ${String(data.categoryId)}`);
  }
  const slug = data.slug ?? slugify(data.name);
  const shops = await getAllShopViews();
  return ItemModel.create({
    ...stripProtected(data as unknown as Record<string, unknown>),
    categoryKey: category.key,
    categoryName: category.name,
    slug,
    shop: shopIdOf(category, shops),
    source: { source: 'app', topic: 'app', post: null, key: `app:${slug}` },
    curatedFields: [],
    offShop: false,
  });
}

/**
 * Atualiza um item. Num item vindo do fórum, os campos editados entram em
 * `curatedFields` e a reimportação deixa de sobrescrevê-los.
 */
export async function updateItem(
  slug: string,
  data: Partial<IItemDoc>,
  // Células de `extra` editadas (`extra.<id>`): a curadoria de `extra` é por célula.
  curatedCells?: string[]
) {
  return updateCurated(
    ItemModel,
    { slug },
    stripProtected(data as Record<string, unknown>),
    curatedCells
  );
}

/** Devolve `field` ao fórum: a próxima importação volta a atualizá-lo. */
export async function releaseItemField(slug: string, field: string) {
  if (field.startsWith('extra.')) {
    // Item com o `extra` inteiro congelado (legado): devolver uma célula troca
    // o congelamento total pelo das outras células que ele tem. Numa única
    // operação (pipeline), para duas devoluções simultâneas não se perderem.
    const doc = await ItemModel.findOne({ slug, curatedFields: 'extra' })
      .select('_id')
      .lean();
    if (doc) {
      const cell = (key: string) => ({ $concat: ['extra.', key] });
      await ItemModel.updateOne(
        { _id: doc._id, curatedFields: 'extra' },
        [
          {
            $set: {
              curatedFields: {
                $setUnion: [
                  {
                    $filter: {
                      input: { $ifNull: ['$curatedFields', []] },
                      cond: { $ne: ['$$this', 'extra'] },
                    },
                  },
                  {
                    $filter: {
                      input: {
                        $map: {
                          input: {
                            $objectToArray: {
                              $ifNull: [{ $ifNull: ['$extra', {}] }, {}],
                            },
                          },
                          in: cell('$$this.k'),
                        },
                      },
                      cond: { $ne: ['$$this', field] },
                    },
                  },
                ],
              },
            },
          },
        ],
        { updatePipeline: true }
      );
    }
  }
  return releaseToForum(ItemModel, { slug }, field);
}

/** Só itens do app: o do fórum sai da loja com a reimportação, não por aqui. */
export async function deleteItem(slug: string) {
  const result = await ItemModel.deleteOne({ slug, 'source.source': 'app' });
  return result.deletedCount > 0;
}
