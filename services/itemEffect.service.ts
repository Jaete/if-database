import ItemEffectModel from '../db/itemEffects/itemEffects';
import type { IItemEffectDef } from '../db/itemEffects/itemEffect.d';
import { camelCase } from './itemTopic.service';
import { releaseToForum, stripProtected, updateCurated } from './itemCuration';

/** Todos os efeitos com nome, ou só os de um escopo (`efeitosRanged`...). */
export async function getAllItemEffects(scope?: string) {
  return ItemEffectModel.find(scope ? { scope } : {})
    .select('-__v')
    .sort({ scope: 1, name: 1 })
    .lean<IItemEffectDef[]>();
}

/** A chave é exata (`efeitosRanged.perseguidora`): o nome sozinho é ambíguo. */
export async function getItemEffectByKey(key: string) {
  return ItemEffectModel.findOne({ key }).select('-__v').lean<IItemEffectDef>();
}

export async function getItemEffectsByKeys(keys: string[]) {
  return ItemEffectModel.find({ key: { $in: keys } })
    .select('-__v')
    .lean<IItemEffectDef[]>();
}

/** Efeito criado no app: origem `app`, a reimportação não o toca. */
export async function createItemEffect(
  data: Pick<IItemEffectDef, 'scope' | 'section' | 'name'> &
    Partial<IItemEffectDef>
) {
  const key = data.key ?? `${data.scope}.${camelCase(data.name)}`;
  return ItemEffectModel.create({
    ...stripProtected(data as unknown as Record<string, unknown>),
    key,
    source: { source: 'app', topic: 'app', post: null, key },
    curatedFields: [],
    offShop: false,
  });
}

export async function updateItemEffect(
  key: string,
  data: Partial<IItemEffectDef>
) {
  return updateCurated(
    ItemEffectModel,
    { key },
    stripProtected(data as Record<string, unknown>)
  );
}

/** Devolve `field` ao fórum: a próxima importação volta a atualizá-lo. */
export async function releaseItemEffectField(key: string, field: string) {
  return releaseToForum(ItemEffectModel, { key }, field);
}

/** Só efeitos do app: o do fórum sai da loja com a reimportação, não por aqui. */
export async function deleteItemEffect(key: string) {
  const result = await ItemEffectModel.deleteOne({
    key,
    'source.source': 'app',
  });
  return result.deletedCount > 0;
}
