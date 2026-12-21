import ItemModel from '../db/items/items';
import ItemEffectModel from '../db/itemEffects/itemEffects';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import ItemShopModel from '../db/itemShops/itemShops';
import type { IItemDoc } from '../db/items/item.d';
import type { IItemEffectDef } from '../db/itemEffects/itemEffect.d';
import type { IItemCategoryDoc } from '../db/itemCategories/itemCategory.d';
import type { IItemShopDoc } from '../db/itemShops/itemShop.d';
import {
  ItemInputError,
  BUILTIN_SHOP_VIEWS,
  cleanCategoryInput,
  cleanNewCategoryInput,
  cleanEffectInput,
  shelveStoredRefs,
  cleanItemInput,
  droppedColumns,
  cleanItemExtra,
  ownExtra,
  hasStoredColumnDefs,
  toCategoryView,
  unsupportedItemKeys,
  toEffectView,
  toItemView,
  type ICatalog,
  type IColumnImpact,
  type IShopView,
} from '../lib/itemCatalog';
import {
  cleanColumnDefs,
  cleanCells,
  columnChangeImpact,
  columnDefsOf,
  type CellValue,
  type IColumnChangeImpact,
  type IColumnDef,
} from '../lib/itemColumns';
import { planMove } from '../lib/itemBulk';
import { mirrorTypedColumns } from './itemMirror';
import { SCOPE_LABELS, prettyFormula, withTierBonus } from '../lib/itemFormat';
import { deleteUnreferencedImages, uploadedImageIds } from './image.service';
import {
  camelCase,
  slugify,
  parseArmorClass,
  parseDamageForms,
  starAbilitiesOf,
  weaponModesOf,
  type IGrip,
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
  createItemCategory,
  deleteItemCategory,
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
  const [items, categories, effects, customShopDocs] = await Promise.all([
    getAllItems(),
    ItemCategoryModel.find({ offShop: { $ne: true } })
      .select('-__v')
      .sort({ topic: 1, name: 1 })
      .lean<IItemCategoryDoc[]>(),
    ItemEffectModel.find({ offShop: { $ne: true } })
      .select('-__v')
      .sort({ scope: 1, name: 1 })
      .lean<IItemEffectDef[]>(),
    ItemShopModel.find()
      .select('-__v')
      .sort({ order: 1, name: 1 })
      .lean<IItemShopDoc[]>(),
  ]);
  const customShops: IShopView[] = customShopDocs.map((s) => ({
    id: s.key,
    name: s.name,
    label: s.label,
    custom: true,
  }));
  const shops: IShopView[] = [...BUILTIN_SHOP_VIEWS, ...customShops];

  const usedBy = new Map<string, { slug: string; name: string }[]>();
  for (const item of items) {
    for (const effect of item.effects) {
      if (effect.type !== 'ref' || !effect.effectId) continue;
      const list = usedBy.get(effect.effectId) ?? [];
      list.push({ slug: item.slug, name: item.name });
      usedBy.set(effect.effectId, list);
    }
  }

  // A categoria criada no app e ainda sem item é rascunho: só a staff a vê
  // (o nome não vaza para o visitante).
  const filled = new Set(items.map((i) => String(i.categoryId)));
  const visible = staff
    ? categories
    : categories.filter(
        (c) =>
          (c.source as { source?: string } | undefined)?.source !== 'app' ||
          filled.has(String(c._id))
      );

  return {
    shops,
    items: items.map((doc) => toItemView(doc as unknown as Raw, staff)),
    categories: visible.map((doc) =>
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

/** `extra.<id>` de cada célula que difere entre o `extra` gravado e o novo. */
function changedCells(current: Raw, next: Raw): string[] {
  return [...new Set([...Object.keys(current), ...Object.keys(next)])]
    .filter((key) => !same(current[key], next[key]))
    .map((key) => `extra.${key}`);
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
      const forms = parseDamageForms(raw, starAbilitiesOf(categoryDescription));
      const rawDamage = forms.primary;
      if (!rawDamage) {
        throw new ItemInputError(
          'Dano: comece pelos dados ou por um número fixo, ex.: d12 + DES + 6.'
        );
      }
      const effectiveTier = (clean.tier ?? current?.tier) as
        string | null | undefined;
      const damage = withTierBonus(rawDamage, effectiveTier);
      const rest: Record<string, unknown> = { ...weapon };
      delete rest.twoHand;
      delete rest.modes;
      delete rest.modesKind;
      const itemName =
        typeof body.name === 'string' ? body.name : (current?.name ?? '');
      const itemProperties = (current?.properties ?? []) as string[];
      const grip: IGrip = {
        properties: itemProperties,
        twoHanded: current?.twoHanded ?? false,
        versatile: false,
      };
      const modesResult = weaponModesOf({
        name: itemName,
        forms,
        grip,
        range: (weapon.range as string | null) ?? null,
      });
      if (modesResult) {
        clean.weapon = {
          ...rest,
          damage,
          modes: modesResult.modes.map((m) => ({
            ...m,
            damage: withTierBonus(m.damage, effectiveTier),
          })),
          modesKind: modesResult.kind,
        };
      } else if (forms.form === 'slash' && forms.alternative) {
        clean.weapon = {
          ...rest,
          damage,
          twoHand: withTierBonus(forms.alternative, effectiveTier),
        };
      } else {
        clean.weapon = { ...rest, damage };
      }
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

const omitKeys = (body: Raw, keys: readonly string[]): Raw =>
  Object.fromEntries(Object.entries(body).filter(([k]) => !keys.includes(k)));

/**
 * Categoria do app com colunas próprias: os campos tipados que dependem de um
 * papel ausente (dano, CA, equipar) são descartados, sem erro. Categoria do
 * fórum não muda.
 */
function gatedKeysOf(category: IItemCategoryDoc): string[] {
  const raw = category as unknown as Raw;
  const own =
    (raw.source as { source?: string } | undefined)?.source === 'app' &&
    hasStoredColumnDefs(raw);
  return own ? unsupportedItemKeys(columnDefsOf(raw)) : [];
}

/** Item novo, de origem `app`: a reimportação não o toca. */
export async function createItemFromInput(rawBody: Raw) {
  // Sem categoria no corpo, a validação do corpo é que explica.
  if (!rawBody.categoryId) cleanItemInput(rawBody, { partial: false });
  const category = await getItemCategoryById(String(rawBody.categoryId));
  if (!category) throw new ItemInputError('Categoria não encontrada.');
  const gated = gatedKeysOf(category);
  const body = omitKeys(rawBody, gated);
  const clean = cleanItemInput(body, { partial: false });
  applyFormulas(clean, body, null, category.description);
  clean.extra = cleanItemExtra(category, (clean.extra as Raw) ?? {});
  mirrorTypedColumns(category as unknown as Raw, clean, null);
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
    // Categoria só de inventário: sem papel de equipamento, nada se equipa.
    ...(gated.includes('slots') ? { slots: [], twoHanded: false } : {}),
    categoryId: category._id,
  } as Parameters<typeof createItem>[0]);
}

/**
 * Edita um item. No item do fórum, cada campo que muda entra em
 * `curatedFields`; trocar a categoria o mantém ligado ao fórum, com
 * `categoryId`, `categoryKey` e `categoryName` protegidos.
 */
export async function updateItemFromInput(slug: string, rawBody: Raw) {
  const current = await getItemBySlug(slug);
  if (!current) return null;
  const target = rawBody.categoryId
    ? await getItemCategoryById(String(rawBody.categoryId))
    : await getItemCategoryById(String(current.categoryId));
  const body = target ? omitKeys(rawBody, gatedKeysOf(target)) : rawBody;
  const shelved = shelveStoredRefs(body.effects, current.effects ?? []);
  const clean = cleanItemInput(
    'effects' in body ? { ...body, effects: shelved.rows } : body,
    { partial: true }
  );
  if (clean.effects) {
    clean.effects = shelved.restore(clean.effects as ItemEffect[]);
  }

  let category: IItemCategoryDoc | null;
  if (clean.categoryId) {
    category = await getItemCategoryById(String(clean.categoryId));
    if (!category) throw new ItemInputError('Categoria não encontrada.');
    clean.categoryId = category._id;
    clean.categoryKey = category.key;
    clean.categoryName = category.name;
  } else {
    category = await getItemCategoryById(String(current.categoryId));
  }
  const categoryDescription = category?.description ?? '';
  if (category && clean.extra) {
    clean.extra = cleanItemExtra(
      category,
      clean.extra as Raw,
      (current.extra ?? {}) as Raw
    );
  }
  applyFormulas(clean, body, current, categoryDescription);

  // When tier changes but the formula is not in the request body, re-derive
  // weapon bonuses from the new tier so the stored bonus stays correct.
  if ('tier' in clean && !('damageRaw' in body)) {
    const existingWeapon = current.weapon as
      import('../db/items/item.d').IItemWeapon | null | undefined;
    if (existingWeapon?.damage) {
      const newTier = (clean.tier ?? null) as string | null;
      const { twoHand, modes, modesKind, ...rest } = existingWeapon;
      clean.weapon = {
        ...rest,
        damage: withTierBonus(existingWeapon.damage, newTier),
        ...(twoHand ? { twoHand: withTierBonus(twoHand, newTier) } : {}),
        ...(modes
          ? {
              modes: modes.map((m) => ({
                ...m,
                damage: withTierBonus(m.damage, newTier),
              })),
              modesKind,
            }
          : {}),
      };
    }
  }

  if (category) {
    mirrorTypedColumns(
      category as unknown as Raw,
      clean,
      current as unknown as Raw
    );
  }
  if (clean.effects) {
    clean.effects = await resolveRefs(clean.effects as ItemEffect[]);
  }

  const changes = onlyChanged(current as unknown as Raw, clean);
  if (!Object.keys(changes).length) return current;
  // `extra` is curated cell by cell: only the keys that actually changed.
  const cells =
    'extra' in changes
      ? changedCells((current.extra ?? {}) as Raw, (changes.extra ?? {}) as Raw)
      : undefined;
  const updated = await updateItem(slug, changes as Partial<IItemDoc>, cells);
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

export interface ICategoryUpdateOptions {
  // Legado (`columns`): confirma a perda de valores das colunas extras.
  confirmColumns?: boolean;
  // `columnDefs`: confirma a perda de dados (coluna removida, tipo com perda).
  confirm?: boolean;
  // `updatedAt` com que a staff abriu a categoria (edição otimista).
  expectedUpdatedAt?: unknown;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Texto do 409 de `columnDefs`: o que se perde, coluna a coluna. */
function impactMessage(impact: IColumnChangeImpact): string {
  const parts: string[] = [];
  for (const r of impact.removed.filter((r) => r.withData > 0)) {
    parts.push(
      `remover "${r.label}" apaga o valor de ${plural(r.withData, 'item', 'itens')}`
    );
  }
  for (const t of impact.typeChanges.filter((t) => t.lost > 0)) {
    parts.push(
      `mudar "${t.label}" para ${t.to} perde o valor de ${plural(t.lost, 'item', 'itens')}`
    );
  }
  return `${parts.join('; ')}. Envie confirm: true para aplicar.`;
}

interface IExtraRow {
  _id: unknown;
  extra?: Record<string, CellValue>;
  source?: { source?: string };
}

/**
 * Confere a mudança de colunas e devolve o impacto. Recusa o que nunca pode
 * (papel mudado, coluna com papel removida) e o que perde dado sem `confirm`.
 */
function checkColumnDefs(
  oldDefs: IColumnDef[],
  newDefs: IColumnDef[],
  rows: IExtraRow[],
  confirm: boolean
): IColumnChangeImpact {
  const impact = columnChangeImpact(
    oldDefs,
    newDefs,
    rows.map((r) => r.extra ?? {})
  );
  if (impact.roleChanges.length) {
    throw new ItemInputError(
      'O papel de uma coluna não muda depois de salvo: ' +
        `${impact.roleChanges.join(', ')}.`
    );
  }
  const locked = impact.removed.filter((r) => r.blocked);
  if (locked.length) {
    throw new ItemConflictError(
      `Coluna com papel não pode ser removida (só ocultada): ${locked
        .map((r) => `"${r.label}"`)
        .join(', ')}.`,
      'column-role-locked',
      409,
      { columnImpact: impact }
    );
  }
  const loses =
    impact.removed.some((r) => r.withData > 0) ||
    impact.typeChanges.some((t) => t.lost > 0);
  if (loses && !confirm) {
    throw new ItemConflictError(
      impactMessage(impact),
      'column-defs-data',
      409,
      { columnImpact: impact }
    );
  }
  return impact;
}

/**
 * Aplica nos itens o que a mudança de colunas pede: tira a chave da coluna
 * removida e converte (ou, perdida, tira) o valor das de tipo novo. Só toca
 * `extra`; no item do fórum, `extra` fica protegido da reimportação.
 */
async function applyColumnDefsToItems(
  rows: IExtraRow[],
  impact: IColumnChangeImpact,
  newDefs: IColumnDef[]
) {
  const removedIds = impact.removed.map((r) => r.id);
  const converted = new Map(
    impact.typeChanges.map((t) => [t.id, newDefs.find((d) => d.id === t.id)!])
  );
  const ops: Parameters<typeof ItemModel.bulkWrite>[0] = [];
  for (const row of rows) {
    const extra = row.extra ?? {};
    const set: Record<string, CellValue> = {};
    const unset: Record<string, ''> = {};
    for (const id of removedIds) {
      if (Object.hasOwn(extra, id)) unset[`extra.${id}`] = '';
    }
    for (const [id, def] of converted) {
      if (!Object.hasOwn(extra, id)) continue;
      const { cells } = cleanCells([{ ...def, required: false }], {
        [id]: extra[id],
      });
      if (Object.hasOwn(cells, id)) {
        if (cells[id] !== extra[id]) set[`extra.${id}`] = cells[id];
      } else unset[`extra.${id}`] = '';
    }
    if (!Object.keys(set).length && !Object.keys(unset).length) continue;
    ops.push({
      updateOne: {
        filter: { _id: row._id as never },
        update: {
          ...(Object.keys(set).length ? { $set: set } : {}),
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
          ...(row.source?.source === 'forum'
            ? { $addToSet: { curatedFields: 'extra' } }
            : {}),
        },
      },
    });
  }
  if (ops.length) await ItemModel.bulkWrite(ops, { ordered: false });
}

/**
 * Edita uma categoria.
 *
 * `columns` (legado): renomear ou remover uma coluna extra que tem valor em
 * algum item perde esse valor; sem `confirmColumns`, recusa dizendo quantos
 * itens perdem.
 *
 * `columnDefs`: o id e o papel de uma coluna salva não mudam (só o rótulo);
 * coluna com papel não sai; remover coluna com dado ou mudar o tipo com perda
 * recusa (409 com o impacto) até vir `confirm`. `expectedUpdatedAt` recusa a
 * gravação se a categoria mudou depois. Mudar os slots padrão vale só para
 * itens novos.
 */
export async function updateCategoryFromInput(
  key: string,
  body: Raw,
  options: ICategoryUpdateOptions = {}
) {
  const current = await getItemCategoryByKey(key);
  if (!current) return null;
  const customDocs = await ItemShopModel.find().lean<IItemShopDoc[]>();
  const allShops = [
    ...BUILTIN_SHOP_VIEWS,
    ...customDocs.map((s) => ({
      id: s.key,
      name: s.name,
      label: s.label,
      custom: true as const,
    })),
  ];
  const clean = cleanCategoryInput(body, {
    fromClient: true,
    existingDefs: columnDefsOf(current),
    shops: allShops,
  });

  let expected: Date | undefined;
  if (options.expectedUpdatedAt !== undefined) {
    expected = new Date(String(options.expectedUpdatedAt));
    if (Number.isNaN(expected.getTime())) {
      throw new ItemInputError('expectedUpdatedAt inválido.');
    }
    if (expected.getTime() !== current.updatedAt?.getTime()) {
      throw new ItemConflictError(
        'A categoria mudou desde que você a abriu. Recarregue e tente de novo.',
        'category-changed'
      );
    }
  }

  const isApp = current.source.source === 'app';
  const stored = hasStoredColumnDefs(current as unknown as Raw);
  let impact: IColumnImpact[] = [];
  let defsPlan: {
    rows: IExtraRow[];
    impact: IColumnChangeImpact;
    defs: IColumnDef[];
  } | null = null;

  if (Array.isArray(clean.columnDefs)) {
    if ('columns' in clean) {
      throw new ItemInputError('Envie `columnDefs` ou `columns`, não os dois.');
    }
    const defs = clean.columnDefs as IColumnDef[];
    const rows = await ItemModel.find({ categoryId: current._id })
      .select('extra source')
      .lean<IExtraRow[]>();
    defsPlan = {
      rows,
      defs,
      impact: checkColumnDefs(
        columnDefsOf(current),
        defs,
        rows,
        options.confirm === true || options.confirmColumns === true
      ),
    };
    // Na categoria do fórum o importador é o dono de `columns`.
    if (isApp) clean.columns = defs.map((d) => d.label);
  } else if (Array.isArray(clean.columns)) {
    if (stored) {
      throw new ItemInputError(
        'Esta categoria tem colunas próprias: edite `columnDefs`.'
      );
    }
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
        items: rows.filter(
          (r) => String(ownExtra(r.extra, d.key) ?? '').trim() !== ''
        ).length,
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
    changes as Partial<IItemCategoryDoc>,
    expected
  );
  if (!updated) {
    // Existia há pouco: só o `updatedAt` pode ter mudado entre a leitura e a gravação.
    throw new ItemConflictError(
      'A categoria mudou desde que você a abriu. Recarregue e tente de novo.',
      'category-changed'
    );
  }
  // Só depois de gravar a categoria: uma falha nela não pode ter perdido dado.
  if (defsPlan) {
    await applyColumnDefsToItems(defsPlan.rows, defsPlan.impact, defsPlan.defs);
  }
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
  if ('shop' in changes) {
    // Os itens do app acompanham a loja; os do fórum guardam o tópico de
    // origem, e a categoria já decide onde aparecem.
    await ItemModel.updateMany(
      { categoryId: current._id, 'source.source': 'app' },
      { $set: { shop: changes.shop } }
    );
  }
  if ('banner' in changes) await dropImages([current.banner]);
  return updated;
}

/** Primeira chave `app:<slug>` livre: o mesmo nome ganha sufixo (`-2`, `-3`…). */
async function freeCategorySlug(name: string): Promise<string> {
  const base = slugify(name).slice(0, 60) || 'categoria';
  for (let n = 1; n < 1000; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await getItemCategoryByKey(`app:${slug}`))) return slug;
  }
  throw new ItemConflictError(
    'Já existem categorias demais com esse nome.',
    'category-exists'
  );
}

/**
 * Categoria nova do app: só inventário (sem dano, CA ou efeito que não venha de
 * coluna ligada a papel), na loja escolhida e com as colunas validadas. A
 * reimportação do fórum não a toca.
 */
export async function createCategoryFromInput(body: Raw) {
  const customDocs = await ItemShopModel.find().lean<IItemShopDoc[]>();
  const allShops = [
    ...BUILTIN_SHOP_VIEWS,
    ...customDocs.map((s) => ({
      id: s.key,
      name: s.name,
      label: s.label,
      custom: true as const,
    })),
  ];
  const clean = cleanNewCategoryInput(body, allShops);
  const defs = clean.columnDefs as IColumnDef[];
  const slug = await freeCategorySlug(String(clean.name));
  const created = await createItemCategory({
    ...clean,
    slug,
    columns: defs.map((d) => d.label),
  } as Parameters<typeof createItemCategory>[0]);
  return { _id: String(created._id), key: created.key, slug: created.slug };
}

/**
 * Exclui uma categoria do app que não tem item algum (conta os que saíram da
 * loja também). A do fórum não se apaga: a próxima importação a traria de volta.
 */
export async function deleteCategoryByKey(key: string): Promise<boolean> {
  const current = await getItemCategoryByKey(key);
  if (!current) return false;
  if (current.source.source !== 'app') {
    throw new ItemConflictError(
      `"${current.name}" veio do fórum: a próxima importação a traria de volta, então ela não é excluída no app.`,
      'category-from-forum'
    );
  }
  const items = await ItemModel.countDocuments({ categoryId: current._id });
  if (items > 0) {
    throw new ItemConflictError(
      `"${current.name}" tem ${plural(items, 'item', 'itens')}. Só categorias vazias podem ser excluídas.`,
      'category-has-items',
      409,
      { items }
    );
  }
  if (!(await deleteItemCategory(key))) {
    throw new ItemConflictError(
      'A categoria mudou desde que você a abriu. Recarregue e tente de novo.',
      'category-changed'
    );
  }
  await dropImages([current.banner]);
  return true;
}

// ─── Em massa ──────────────────────────────────────────────────────────────

const BULK_MAX = 500;

function cleanSlugs(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.some((s) => typeof s !== 'string')) {
    throw new ItemInputError('Selecione ao menos um item.');
  }
  const slugs = [...new Set(raw as string[])].filter(Boolean);
  if (!slugs.length) throw new ItemInputError('Selecione ao menos um item.');
  if (slugs.length > BULK_MAX) {
    throw new ItemInputError(`No máximo ${BULK_MAX} itens por vez.`);
  }
  return slugs;
}

/** Exclui vários: o do app some, o do fórum sai da loja (como no individual). */
export async function removeItems(rawSlugs: unknown) {
  const slugs = cleanSlugs(rawSlugs);
  let deleted = 0;
  let hidden = 0;
  let missing = 0;
  for (const slug of slugs) {
    const result = await removeItem(slug);
    if (result === 'deleted') deleted += 1;
    else if (result === 'hidden') hidden += 1;
    else missing += 1;
  }
  return { deleted, hidden, missing };
}

/**
 * Move vários para outra categoria. As células de `extra` seguem pelo rótulo
 * da coluna; as colunas que o destino não tem são criadas.
 */
export async function moveItems(rawSlugs: unknown, rawCategoryId: unknown) {
  const slugs = cleanSlugs(rawSlugs);
  const target = await getItemCategoryById(String(rawCategoryId ?? ''));
  if (!target) throw new ItemInputError('Categoria de destino não encontrada.');

  const docs = (
    await Promise.all(slugs.map((slug) => getItemBySlug(slug)))
  ).filter((d): d is IItemDoc => !!d);
  const moving = docs.filter(
    (d) => String(d.categoryId) !== String(target._id)
  );
  if (!moving.length) return { moved: 0, newColumns: [] as string[] };

  const sources = new Map<string, IItemCategoryDoc>();
  for (const id of new Set(moving.map((d) => String(d.categoryId)))) {
    const found = await getItemCategoryById(id);
    if (found) sources.set(id, found);
  }
  const plan = planMove(
    sources,
    moving.map((d) => ({
      slug: d.slug,
      categoryId: String(d.categoryId),
      extra: (d.extra ?? null) as Record<string, unknown> | null,
    })),
    target
  );

  if (plan.newColumns.length) {
    const checked = cleanColumnDefs(plan.defs);
    if (!checked.ok) {
      throw new ItemInputError(
        `Não foi possível criar as colunas no destino: ${checked.errors.join(' ')}`
      );
    }
    await updateItemCategory(target.key, {
      columnDefs: checked.defs,
      columns: checked.defs.map((d) => d.label),
    } as Partial<IItemCategoryDoc>);
  }

  for (const doc of moving) {
    const extra = plan.extras.get(doc.slug) ?? {};
    await updateItem(
      doc.slug,
      {
        categoryId: target._id,
        categoryKey: target.key,
        categoryName: target.name,
        extra,
      } as Partial<IItemDoc>,
      Object.keys(extra).map((k) => `extra.${k}`)
    );
  }
  return {
    moved: moving.length,
    newColumns: plan.newColumns.map((c) => c.label),
  };
}
