'use client';

import { useState } from 'react';
import type { ItemSlot } from '@/db/items/item.d';
import type { ItemKind } from '@/services/itemTopic.service';
import {
  draftError,
  draftOf,
  effectToSend,
  isUntouchedUnresolvedRef,
  customColumnsOf,
  defaultKindOf,
  type EffectDraft,
  type ICatalog,
  type ICategoryView,
  type IItemView,
} from '@/lib/itemCatalog';
import { parseNumber, type IColumnDef } from '@/lib/itemColumns';
import { prettyFormula } from '@/lib/itemFormat';
import { api, itemUrl } from '../api';

export interface IItemDraft {
  name: string;
  categoryId: string;
  kind: ItemKind;
  tier: string;
  price: string;
  availability: string;
  packSize: string;
  description: string;
  icon: string;
  slots: ItemSlot[];
  twoHanded: boolean;
  damageRaw: string;
  armorRaw: string;
  target: string;
  extra: Record<string, string>;
  effects: EffectDraft[];
  // Círculo de cada feitiço do grimório ('' = a definir).
  circles: string[];
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));

export function draftFromItem(item: IItemView): IItemDraft {
  return {
    name: item.name,
    categoryId: item.categoryId,
    kind: item.kind,
    tier: item.tier ?? '',
    price: text(item.price),
    availability: text(item.availability),
    packSize: text(item.packSize),
    description: item.description ?? '',
    icon: item.icon ?? '',
    slots: [...item.slots],
    twoHanded: item.twoHanded,
    damageRaw: prettyFormula(item.weapon?.damage.raw),
    armorRaw: prettyFormula(item.armor?.raw),
    target: item.target ?? '',
    extra: Object.fromEntries(
      Object.entries(item.extra).map(([k, v]) => [k, String(v)])
    ),
    effects: item.effects.map(draftOf),
    circles: (item.contents ?? []).map((s) => text(s.circle)),
  };
}

export function draftNew(category: ICategoryView): IItemDraft {
  return {
    name: '',
    categoryId: category._id,
    kind: defaultKindOf(category),
    tier: '',
    price: '',
    availability: '',
    packSize: '',
    description: '',
    icon: '',
    slots: [...category.defaultSlots],
    twoHanded: category.twoHanded,
    damageRaw: '',
    armorRaw: '',
    target: '',
    extra: {},
    effects: [],
    circles: [],
  };
}

const DAMAGE = /^(\d*d\d+|\d+)/i;
const ARMOR = /^(\+\s*\d+|\d+)/;

export type DraftErrors = Record<string, string>;

/** Erros que dá para ver antes de mandar; o servidor valida de novo. */
export function validate(
  draft: IItemDraft,
  options: {
    priceRequired: boolean;
    baseEffects?: EffectDraft[];
    // Colunas personalizadas da categoria (chaves `x:<id>` nos erros).
    customDefs?: IColumnDef[];
  }
): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.name.trim()) errors.name = 'Dê um nome ao item.';
  const price = draft.price.trim();
  if (price === '' ? options.priceRequired : !/^\d+$/.test(price)) {
    errors.price = 'Informe o custo em Gil (0 ou mais).';
  }
  const availability = draft.availability.trim();
  if (
    availability !== '' &&
    !(/^\d+$/.test(availability) && +availability <= 100)
  ) {
    errors.availability = 'Disponibilidade vai de 0 a 100%.';
  }
  const pack = draft.packSize.trim();
  if (pack !== '' && !(/^\d+$/.test(pack) && +pack >= 1)) {
    errors.packSize = 'Informe um número inteiro a partir de 1.';
  }
  if (draft.damageRaw.trim() && !DAMAGE.test(draft.damageRaw.trim())) {
    errors.damageRaw =
      'Comece pelos dados ou por um número fixo, ex.: d12 + DES + 6.';
  }
  if (draft.armorRaw.trim() && !ARMOR.test(draft.armorRaw.trim())) {
    errors.armorRaw = 'Use um número, "+2" ou algo como 12 + DES (máx. 2).';
  }
  for (const def of options.customDefs ?? []) {
    const raw = (draft.extra[def.id] ?? '').trim();
    if (!raw) {
      if (def.required) errors[`x:${def.id}`] = `“${def.label}” é obrigatória.`;
    } else if (def.type === 'number' || def.type === 'gil') {
      const n = parseNumber(raw);
      if (n === null) errors[`x:${def.id}`] = 'Informe um número.';
      else if (def.type === 'gil' && (!Number.isInteger(n) || n < 0)) {
        errors[`x:${def.id}`] = 'Informe o valor em gil (inteiro, 0 ou mais).';
      }
    } else if (
      def.type === 'text' &&
      def.asLink &&
      !/^https?:\/\//i.test(raw)
    ) {
      errors[`x:${def.id}`] = 'Use um endereço que comece com https://';
    }
  }
  // Só a lista alterada é validada, e só nas linhas que mudaram: o item do
  // fórum pode trazer um `ref` sem par no catálogo que o editor não tocou.
  const { baseEffects } = options;
  if (!baseEffects || !same(draft.effects, baseEffects)) {
    draft.effects.forEach((effect, i) => {
      if (isUntouchedUnresolvedRef(effect, baseEffects)) return;
      const error = draftError(effect, i);
      if (error) errors[`fx${i}`] = error;
    });
  }
  return errors;
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Só o que o formulário mudou em relação ao ponto de partida. */
function buildPayload(
  draft: IItemDraft,
  base: IItemDraft | null,
  item: IItemView | null
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const set = (key: string, value: unknown, was: unknown) => {
    if (!base || !same(value, was)) out[key] = value;
  };
  const nullable = (v: string) => (v.trim() === '' ? null : v.trim());
  const num = (v: string) => (v.trim() === '' ? null : Number(v));

  set('name', draft.name.trim(), base?.name.trim());
  set('categoryId', draft.categoryId, base?.categoryId);
  set('kind', draft.kind, base?.kind);
  set('tier', nullable(draft.tier), nullable(base?.tier ?? ''));
  set('price', num(draft.price), num(base?.price ?? ''));
  set('availability', num(draft.availability), num(base?.availability ?? ''));
  set('packSize', num(draft.packSize), num(base?.packSize ?? ''));
  set(
    'description',
    nullable(draft.description),
    nullable(base?.description ?? '')
  );
  set('icon', nullable(draft.icon), nullable(base?.icon ?? ''));
  set('slots', draft.slots, base?.slots);
  set('twoHanded', draft.twoHanded, base?.twoHanded);
  set('target', nullable(draft.target), nullable(base?.target ?? ''));
  if (!base || draft.damageRaw.trim() !== base.damageRaw.trim()) {
    if (draft.damageRaw.trim() || base) out.damageRaw = draft.damageRaw.trim();
  }
  if (!base || draft.armorRaw.trim() !== base.armorRaw.trim()) {
    if (draft.armorRaw.trim() || base) out.armorRaw = draft.armorRaw.trim();
  }
  set('extra', draft.extra, base?.extra);
  if (!base || !same(draft.effects, base.effects)) {
    out.effects = draft.effects.map((e, i) =>
      effectToSend(e, i, base?.effects)
    );
  }
  if (item?.contents && !same(draft.circles, base?.circles)) {
    out.contents = item.contents.map((spell, i) => ({
      ...spell,
      circle: draft.circles[i] === '' ? null : Number(draft.circles[i]),
    }));
  }
  return out;
}

interface IOptions {
  item: IItemView | null;
  catalog: ICatalog;
  defaultCategoryId: string | null;
  onSaved: (message: string) => void | Promise<void>;
  onClose: () => void;
  onReleased: () => void | Promise<void>;
}

/** Categoria e campos que o formulário protege juntos ao liberar. */
const CATEGORY_FIELD = 'categoryId';

export const useItemEditor = ({
  item,
  catalog,
  defaultCategoryId,
  onSaved,
  onClose,
  onReleased,
}: IOptions) => {
  const firstCategory =
    catalog.categories.find((c) => c._id === defaultCategoryId) ??
    catalog.categories[0];
  const base = item ? draftFromItem(item) : null;
  const [draft, setDraft] = useState<IItemDraft>(
    () => base ?? draftNew(firstCategory)
  );
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [curated, setCurated] = useState<string[]>(item?.curatedFields ?? []);

  const category = catalog.categories.find((c) => c._id === draft.categoryId);
  const extraColumns = category ? customColumnsOf(category) : [];

  const ownColumns = !!category?.isApp && !!category.hasStoredColumnDefs;
  const hasPriceRole = category?.columnDefs.some((d) => d.role === 'price');
  const errors = validate(draft, {
    // Categoria do app sem coluna de preço não pede custo.
    priceRequired:
      (!item || item.price !== null) && (!ownColumns || !!hasPriceRole),
    baseEffects: base?.effects,
    customDefs: extraColumns.map((c) => c.def),
  });
  const errorCount = Object.keys(errors).length;

  const patch = (change: Partial<IItemDraft>) =>
    setDraft((current) => ({ ...current, ...change }));

  /**
   * Item novo leva o tipo e os slots padrão da categoria; item existente só
   * troca de categoria, sem perder slots, tipo nem colunas extras.
   */
  const changeCategory = (categoryId: string) => {
    const next = catalog.categories.find((c) => c._id === categoryId);
    if (!next) return;
    if (item) {
      patch({ categoryId });
      return;
    }
    patch({
      categoryId,
      kind: defaultKindOf(next),
      slots: [...next.defaultSlots],
      twoHanded: next.twoHanded,
      extra: {},
    });
  };

  const save = async () => {
    setTried(true);
    setSubmitError(null);
    if (errorCount) return;
    setSaving(true);
    const payload = buildPayload(draft, base, item);
    const res = item
      ? await api('PUT', itemUrl(item.slug), payload)
      : await api('POST', '/api/items', payload);
    setSaving(false);
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }
    onClose();
    await onSaved(
      item
        ? 'Item salvo. Campos alterados ficam protegidos na reimportação.'
        : 'Item criado.'
    );
  };

  /** "Devolver ao fórum": grava na hora; o valor só muda na próxima importação. */
  const release = async (field: string) => {
    if (!item) return;
    const res = await api('POST', `${itemUrl(item.slug)}/release`, { field });
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }
    setCurated((current) => {
      const kept = current.filter(
        (f) =>
          f !== field &&
          !(
            field === CATEGORY_FIELD &&
            (f === 'categoryKey' || f === 'categoryName')
          )
      );
      // A cell released from a whole-`extra` freeze leaves the others frozen.
      if (field.startsWith('extra.') && kept.includes('extra')) {
        return [
          ...kept.filter((f) => f !== 'extra'),
          ...Object.keys(item.extra ?? {})
            .map((key) => `extra.${key}`)
            .filter((entry) => entry !== field),
        ];
      }
      return kept;
    });
    setNotice('Campo devolvido: volta a seguir o fórum na próxima importação.');
    await onReleased();
  };

  return {
    draft,
    patch,
    changeCategory,
    category,
    extraColumns,
    errors,
    errorCount,
    tried,
    saving,
    submitError,
    notice,
    curated,
    save,
    release,
    isCurated: (field: string) =>
      !!item &&
      !item.isApp &&
      (curated.includes(field) ||
        (field.startsWith('extra.') && curated.includes('extra'))),
  };
};
