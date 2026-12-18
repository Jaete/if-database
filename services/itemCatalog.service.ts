import ItemModel from '../db/items/items';
import ItemEffectModel from '../db/itemEffects/itemEffects';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import type { IItemDoc } from '../db/items/item.d';
import type { IItemEffectDef } from '../db/itemEffects/itemEffect.d';
import type { IItemCategoryDoc } from '../db/itemCategories/itemCategory.d';
import {
  ItemInputError,
  cleanCategoryInput,
  cleanEffectInput,
  shelveStoredRefs,
  cleanItemInput,
  droppedColumns,
  toCategoryView,
  toEffectView,
  toItemView,
  type ICatalog,
  type IColumnImpact,
} from '../lib/itemCatalog';
import type { CellValue } from '../lib/itemColumns';
import { SCOPE_LABELS, prettyFormula } from '../lib/itemFormat';
import { deleteUnreferencedImages, uploadedImageIds } from './image.service';
import {
  camelCase,
  parseArmorClass,
  parseDamage,
  starAbilitiesOf,
  type ItemEffect,
  type ItemEffectScope,
} from './itemTopic.service';
import {
  createItem,
  getAllItems,
  getItemBySlug,
  updateItem,
} from './item.service';
import {
  createItemEffect,
  getItemEffectByKey,
  getItemEffectsByKeys,
  updateItemEffect,
} from './itemEffect.service';
import {
  getItemCategoryByKey,
  getItemCategoryById,
  updateItemCategory,
} from './itemCategory.service';

/**
 * As regras de negócio das rotas de itens: leitura do catálogo (redigida por
 * papel), saneamento do que a staff grava e as recusas (efeito em uso, coluna
 * com dados). As rotas só traduzem isso em HTTP.
 */

/** Recusa por regra de negócio; `status` é o HTTP que a rota devolve. */
export class ItemConflictError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status = 409,
    readonly details?: unknown
  ) {
    super(message);
    this.name = 'ItemConflictError';
  }
}

type Raw = Record<string, unknown>;

// ─── Leitura ───────────────────────────────────────────────────────────────

/**
 * O catálogo inteiro numa ida ao banco: itens da loja, categorias e efeitos
 * com a lista de quem os usa. Itens fora da loja não aparecem. `staff` decide
 * se curadoria, avisos e origem acompanham.
 */
export async function getCatalog(staff: boolean): Promise<ICatalog> {
  const [items, categories, effects] = await Promise.all([
    getAllItems(),
    ItemCategoryModel.find({ offShop: { $ne: true } })
      .select('-__v')
      .sort({ topic: 1, name: 1 })
      .lean<IItemCategoryDoc[]>(),
    ItemEffectModel.find({ offShop: { $ne: true } })
      .select('-__v')
      .sort({ scope: 1, name: 1 })
      .lean<IItemEffectDef[]>(),
  ]);

  const usedBy = new Map<string, { slug: string; name: string }[]>();
  for (const item of items) {
    for (const effect of item.effects) {
      if (effect.type !== 'ref' || !effect.effectId) continue;
      const list = usedBy.get(effect.effectId) ?? [];
      list.push({ slug: item.slug, name: item.name });
      usedBy.set(effect.effectId, list);
    }
  }

  return {
    items: items.map((doc) => toItemView(doc as unknown as Raw, staff)),
    categories: categories.map((doc) =>
      toCategoryView(doc as unknown as Raw, staff)
    ),
    effects: effects.map((doc) =>
      toEffectView(doc as unknown as Raw, usedBy.get(doc.key) ?? [], staff)
    ),
  };
}

// ─── Comparação ────────────────────────────────────────────────────────────

const canon = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canon);
  if (value && typeof value === 'object') {
    const source = value as Raw;
    return Object.fromEntries(
      Object.keys(source)
        .sort()
        .map((key) => [key, canon(source[key])])
    );
  }
  return value ?? null;
};
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/**
 * Só o que de fato mudou: o editor manda o formulário inteiro, e gravar o que
 * a staff não tocou curaria o campo à toa.
 */
function onlyChanged(current: Raw, next: Raw): Raw {
  return Object.fromEntries(
    Object.entries(next).filter(
      ([field, value]) => !same(current[field], value)
    )
  );
}

// ─── Itens ─────────────────────────────────────────────────────────────────

/** Apaga as imagens enviadas que nenhum documento mais usa (após gravar). */
const dropImages = (urls: (string | null | undefined)[]) =>
  deleteUnreferencedImages(uploadedImageIds(urls));

/** Cada `ref` ganha nome, escopo e chave do efeito que existe no catálogo. */
async function resolveRefs(effects: ItemEffect[]): Promise<ItemEffect[]> {
  const keys = effects.flatMap((e) =>
    e.type === 'ref' && e.effectId ? [e.effectId] : []
  );
  const defs = await getItemEffectsByKeys(keys);
  const byKey = new Map(defs.map((d) => [d.key, d]));
  return effects.map((effect) => {
    // Sem `effectId`, só chega aqui a linha idêntica à gravada (ver `shelveStoredRefs`).
    if (effect.type !== 'ref' || !effect.effectId) return effect;
    const def = byKey.get(effect.effectId ?? '');
    if (!def) {
      throw new ItemInputError(
        `O efeito "${effect.name || effect.effectId}" não existe no catálogo.`
      );
    }
    return {
      type: 'ref',
      effectId: def.key,
      forumKey: def.key,
      scope: def.scope,
      name: def.name,
    };
  });
}

interface IFormulas {
  damageRaw?: unknown;
  armorRaw?: unknown;
}

/** Texto de dano e de CA → o objeto gravado (o fórum guarda os dois). */
function applyFormulas(
  clean: Raw,
  body: Raw & IFormulas,
  current: Partial<IItemDoc> | null,
  categoryDescription: string
) {
  if ('damageRaw' in body) {
    const raw = String(body.damageRaw ?? '').trim();
    const weapon = current?.weapon ?? {
      damage: null,
      range: null,
      extraRange: null,
      shots: null,
      reload: null,
    };
    if (!raw) clean.weapon = null;
    else if (raw !== prettyFormula(weapon.damage?.raw ?? '')) {
      const damage = parseDamage(raw, starAbilitiesOf(categoryDescription));
      if (!damage) {
        throw new ItemInputError(
          'Dano: comece pelos dados ou por um número fixo, ex.: d12 + DES + 6.'
        );
      }
      clean.weapon = { ...weapon, damage };
    }
  }
  if ('armorRaw' in body) {
    const raw = String(body.armorRaw ?? '').trim();
    if (!raw) clean.armor = null;
    else if (raw !== prettyFormula(current?.armor?.raw ?? '')) {
      const armor = parseArmorClass(raw);
      if (!armor) {
        throw new ItemInputError(
          'CA: use um número, "+2" ou algo como "12 + DES (máx. 2)".'
        );
      }
      clean.armor = armor;
    }
  }
}

/** Item novo, de origem `app`: a reimportação não o toca. */
export async function createItemFromInput(body: Raw) {
  const clean = cleanItemInput(body, { partial: false });
  const category = await getItemCategoryById(String(clean.categoryId));
  if (!category) throw new ItemInputError('Categoria não encontrada.');
  applyFormulas(clean, body, null, category.description);
  if (clean.effects) {
    clean.effects = await resolveRefs(clean.effects as ItemEffect[]);
  }
  const { categoryId: _ignored, ...rest } = clean;
  void _ignored;
  return createItem({
    // A categoria dá o ponto de partida; o que veio no corpo vence.
    slots: category.defaultSlots,
    twoHanded: category.twoHanded,
    properties: category.properties,
    ...rest,
    categoryId: category._id,
  } as Parameters<typeof createItem>[0]);
}

/**
 * Edita um item. No item do fórum, cada campo que muda entra em
 * `curatedFields`; trocar a categoria o mantém ligado ao fórum, com
 * `categoryId`, `categoryKey` e `categoryName` protegidos.
 */
export async function updateItemFromInput(slug: string, body: Raw) {
  const current = await getItemBySlug(slug);
  if (!current) return null;
  const shelved = shelveStoredRefs(body.effects, current.effects ?? []);
  const clean = cleanItemInput(
    'effects' in body ? { ...body, effects: shelved.rows } : body,
    { partial: true }
  );
  if (clean.effects) {
    clean.effects = shelved.restore(clean.effects as ItemEffect[]);
  }

  let categoryDescription = '';
  if (clean.categoryId) {
    const category = await getItemCategoryById(String(clean.categoryId));
    if (!category) throw new ItemInputError('Categoria não encontrada.');
    categoryDescription = category.description;
    clean.categoryId = category._id;
    clean.categoryKey = category.key;
    clean.categoryName = category.name;
  } else {
    const category = await getItemCategoryById(String(current.categoryId));
    categoryDescription = category?.description ?? '';
  }
  applyFormulas(clean, body, current, categoryDescription);
  if (clean.effects) {
    clean.effects = await resolveRefs(clean.effects as ItemEffect[]);
  }

  const changes = onlyChanged(current as unknown as Raw, clean);
  if (!Object.keys(changes).length) return current;
  const updated = await updateItem(slug, changes as Partial<IItemDoc>);
  // O ícone trocado ou removido apaga o arquivo antigo, se mais nada o usa.
  if ('icon' in changes) await dropImages([current.icon]);
  return updated;
}

/**
 * Exclui um item do catálogo. O do app some de vez; o do fórum sai da loja
 * (`offShop`, protegido), porque apagá-lo faria a próxima importação trazê-lo
 * de volta como novo.
 *
 * As fichas guardam a própria cópia do item, então nada que está numa ficha
 * muda: a remoção lá é manual, depois. Hoje nenhuma ficha referencia item (a
 * fase 3 é que liga), então não há o que conferir aqui; quando houver, a
 * regra continua sendo esta, sem bloquear a exclusão.
 */
export async function removeItem(
  slug: string
): Promise<'deleted' | 'hidden' | null> {
  const current = await getItemBySlug(slug);
  if (!current) return null;
  if (current.source.source === 'app') {
    await ItemModel.deleteOne({ slug });
    await dropImages([current.icon]);
    return 'deleted';
  }
  await updateItem(slug, { offShop: true });
  return 'hidden';
}

// ─── Efeitos ───────────────────────────────────────────────────────────────

/** Efeito novo: a chave é `<escopo>.<nome>`; o mesmo nome em outro escopo é outro. */
export async function createEffectFromInput(body: Raw) {
  const clean = cleanEffectInput(body, { partial: false });
  const scope = clean.scope as ItemEffectScope;
  const key = `${scope}.${camelCase(String(clean.name))}`;
  if (await getItemEffectByKey(key)) {
    throw new ItemConflictError(
      `Já existe um efeito "${clean.name}" em ${SCOPE_LABELS[scope]}.`,
      'effect-exists'
    );
  }
  return createItemEffect({
    ...clean,
    key,
    section: SCOPE_LABELS[scope],
  } as Parameters<typeof createItemEffect>[0]);
}

/** O escopo é parte da chave, então não muda depois de criado. */
export async function updateEffectFromInput(key: string, body: Raw) {
  const current = await getItemEffectByKey(key);
  if (!current) return null;
  const clean = cleanEffectInput(body, { partial: true });
  delete clean.scope;
  const changes = onlyChanged(current as unknown as Raw, clean);
  if (!Object.keys(changes).length) return current;
  return updateItemEffect(key, changes as Partial<IItemEffectDef>);
}

/** Itens (da loja ou não) que apontam para o efeito. */
export async function itemsUsingEffect(key: string) {
  return ItemModel.find({ 'effects.effectId': key })
    .select('name slug')
    .sort({ name: 1 })
    .lean<{ name: string; slug: string }[]>();
}

/**
 * Exclui um efeito que nenhum item usa. Em uso, recusa dizendo quantos itens
 * o usam. O do fórum sai da loja (protegido) em vez de ser apagado.
 */
export async function removeEffect(
  key: string
): Promise<'deleted' | 'hidden' | null> {
  const current = await getItemEffectByKey(key);
  if (!current) return null;
  const users = await itemsUsingEffect(key);
  if (users.length) {
    const names = users
      .slice(0, 4)
      .map((u) => u.name)
      .join(', ');
    const more = users.length > 4 ? ` e mais ${users.length - 4}` : '';
    throw new ItemConflictError(
      `Este efeito é usado por ${users.length} ${
        users.length === 1 ? 'item' : 'itens'
      } (${names}${more}). Remova-o dos itens antes de excluir.`,
      'effect-in-use',
      409,
      { items: users.length }
    );
  }
  if (current.source.source === 'app') {
    await ItemEffectModel.deleteOne({ key });
    return 'deleted';
  }
  await updateItemEffect(key, { offShop: true });
  return 'hidden';
}

// ─── Categorias ────────────────────────────────────────────────────────────

/**
 * Edita uma categoria. Renomear ou remover uma coluna extra que tem valor em
 * algum item perde esse valor: sem `confirmColumns`, recusa dizendo quantos
 * itens perdem. Mudar os slots padrão vale só para itens novos (nenhum item
 * existente é tocado).
 */
export async function updateCategoryFromInput(
  key: string,
  body: Raw,
  options: { confirmColumns?: boolean } = {}
) {
  const current = await getItemCategoryByKey(key);
  if (!current) return null;
  const clean = cleanCategoryInput(body);
  let impact: IColumnImpact[] = [];

  if (Array.isArray(clean.columns)) {
    const rows = await ItemModel.find({ categoryId: current._id })
      .select('extra')
      .lean<{ extra?: Record<string, CellValue> }[]>();
    const extraKeys = new Set(rows.flatMap((r) => Object.keys(r.extra ?? {})));
    const dropped = droppedColumns(
      current.columns,
      clean.columns as string[],
      extraKeys
    );
    impact = dropped
      .map((d) => ({
        ...d,
        items: rows.filter((r) => String(r.extra?.[d.key] ?? '').trim() !== '')
          .length,
      }))
      .filter((d) => d.items > 0);

    if (impact.length && !options.confirmColumns) {
      const parts = impact.map(
        (d) =>
          `"${d.label}"${d.renamedTo ? ` (renomeada para "${d.renamedTo}")` : ''}: ${d.items} ${
            d.items === 1 ? 'item perde' : 'itens perdem'
          } o valor`
      );
      throw new ItemConflictError(parts.join('; ') + '.', 'column-data', 409, {
        impact,
      });
    }
  }

  const changes = onlyChanged(current as unknown as Raw, clean);
  if (!Object.keys(changes).length) return current;
  const updated = await updateItemCategory(
    key,
    changes as Partial<IItemCategoryDoc>
  );
  // Só depois de gravar a categoria: uma falha nela não pode ter perdido dado.
  for (const d of impact) {
    // O valor sai dos itens que o tinham; no do fórum, `extra` fica protegido
    // para a reimportação não o devolver.
    const has = {
      categoryId: current._id,
      [`extra.${d.key}`]: { $exists: true },
    };
    await ItemModel.updateMany(
      { ...has, 'source.source': 'forum' },
      { $addToSet: { curatedFields: 'extra' } }
    );
    await ItemModel.updateMany(has, { $unset: { [`extra.${d.key}`]: '' } });
  }
  if ('banner' in changes) await dropImages([current.banner]);
  return updated;
}
