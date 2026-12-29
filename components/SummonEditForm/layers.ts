/**
 * The layers a field of a form can come from (own override of a use, the form,
 * the Bestiary, the origin) and the edits of the fields that only some
 * species have: uses, branches, hidden forms. Pure.
 */
import type {
  IFormOverride,
  ISummon,
  ISummonForm,
  ISummonSheet,
  IUseOverride,
  TFormVariant,
  TUse,
} from '../../db/summons/summon';
import { fold } from '../../lib/raceDoc/text';
import { effectiveForm, type ISummonSource } from '../../lib/summon/resolve';
import { hiddenFormIds, lineageOf, originIndex } from '../../lib/summon/tree';
import { usesOf } from '../../lib/summon/uses';
import { asSaved, isEmpty, put } from './draft';

type TRecord = Record<string, unknown>;

/** The draft with the Bestiary sheets its forms point to, by form id. */
export type TFormSource = ISummon & Pick<ISummonSource, 'monsters'>;

export type TFieldSource = 'use' | 'own' | 'monster' | 'parent';

export interface ILayered {
  value: unknown;
  src?: TFieldSource;
  /** Name of the origin, when the value comes from it. */
  from?: string;
}

const inner = (group: string, keys: string[]) =>
  keys.map((key) => `${group}.${key}`);

/** One entry per field of the sheet; lists are a field each. */
export const LEAVES: string[] = [
  ...inner('stats', ['str', 'dex', 'con', 'int', 'wis', 'cha']),
  'hp',
  'ac',
  ...inner('speed', ['walk', 'fly', 'swim', 'climb', 'burrow', 'note']),
  'size',
  'area',
  'savingThrows',
  'skills',
  ...inner('defenses', [
    'vulnerabilities',
    'resistances',
    'damageImmunities',
    'conditionImmunities',
  ]),
  ...inner('senses', [
    'passivePerception',
    'darkvision',
    'blindsight',
    'tremorsense',
    'truesight',
  ]),
  'languages',
  'traits',
  'actions',
  'bonusActions',
  'reactions',
];

export const getLeaf = (sheet: object | undefined, leaf: string): unknown => {
  const [group, key] = leaf.split('.');
  const value = (sheet as TRecord | undefined)?.[group];
  return key ? (value as TRecord | undefined)?.[key] : value;
};

export const isNone = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && !value.length) ||
  (typeof value === 'object' && isEmpty(value as object));

/** The sheet with the leaf written; nothing written removes it. */
export function setLeaf(
  sheet: Partial<ISummonSheet>,
  leaf: string,
  value: unknown
): Partial<ISummonSheet> {
  const [group, key] = leaf.split('.');
  const next = { ...sheet } as TRecord;
  if (!key) {
    if (isNone(value)) delete next[group];
    else next[group] = value;
  } else {
    const part = { ...(next[group] as TRecord | undefined) };
    if (isNone(value)) delete part[key];
    else part[key] = value;
    if (isEmpty(part)) delete next[group];
    else next[group] = part;
  }
  return next as Partial<ISummonSheet>;
}

/** Field by field: with a use, or with a Bestiary sheet in the lineage. */
export const perField = (draft: ISummon, index: number, use?: TUse) =>
  !!use || lineageOf(draft.forms, index).some((f) => f.monster?.useSheet);

/** The layer an edit writes to. */
export const layerOf = (
  draft: ISummon,
  formId: string,
  use?: TUse
): Partial<ISummonSheet> =>
  (use
    ? draft.overrides?.[use]?.forms?.[formId]?.sheet
    : draft.forms.find((f) => f.id === formId)?.sheet) ?? {};

/**
 * What the field reads as. With `below`, the layer being edited is ignored:
 * what "going back" would give.
 */
export function layeredLeaf(
  source: TFormSource,
  index: number,
  leaf: string,
  use?: TUse,
  below = false
): ILayered {
  const form = source.forms[index];
  const found = (value: unknown, src: TFieldSource, from?: string) =>
    ({ value, src, ...(from ? { from } : {}) }) as ILayered;

  if (use && !below) {
    const value = getLeaf(
      source.overrides?.[use]?.forms?.[form.id]?.sheet,
      leaf
    );
    if (!isNone(value)) return found(value, 'use');
  }
  if (use || !below) {
    const value = getLeaf(form.sheet, leaf);
    if (!isNone(value)) return found(value, 'own');
  }
  if (form.monster?.useSheet) {
    const value = getLeaf(source.monsters?.[form.id]?.sheet, leaf);
    if (!isNone(value)) return found(value, 'monster');
  }
  const origin = source.forms[originIndex(source.forms, index)];
  if (!origin) return { value: undefined };
  const sheet = effectiveForm(
    { ...asSaved(source), monsters: source.monsters } as TFormSource,
    origin.id,
    use
  )?.sheet;
  const value = getLeaf(sheet, leaf);
  return isNone(value)
    ? { value: undefined }
    : found(value, 'parent', origin.name || 'forma anterior');
}

// ── Uses of a species ──────────────────────────────────────────────────────

const USES: TUse[] = ['summon', 'animal'];

export const toggleUse = (draft: ISummon, use: TUse, on: boolean): ISummon => {
  const current = usesOf(draft);
  return {
    ...draft,
    categories: USES.filter((u) => (u === use ? on : current.includes(u))),
  };
};

const withOverride = (
  draft: ISummon,
  use: TUse,
  next: IUseOverride
): ISummon => {
  const overrides = { ...draft.overrides };
  if (isEmpty(next)) delete overrides[use];
  else overrides[use] = next;
  return put(draft, 'overrides', isEmpty(overrides) ? undefined : overrides);
};

export const setUseText = (
  draft: ISummon,
  use: TUse,
  key: 'summary' | 'description' | 'role',
  value: string
) => withOverride(draft, use, put({ ...draft.overrides?.[use] }, key, value));

export function setUseForm(
  draft: ISummon,
  use: TUse,
  formId: string,
  change: (override: IFormOverride) => IFormOverride
): ISummon {
  const override: IUseOverride = { ...draft.overrides?.[use] };
  const forms = { ...override.forms };
  const next = change({ ...forms[formId] });
  if (next.sheet && isEmpty(next.sheet)) delete next.sheet;
  if (isEmpty(next)) delete forms[formId];
  else forms[formId] = next;
  return withOverride(
    draft,
    use,
    put(override, 'forms', isEmpty(forms) ? undefined : forms)
  );
}

/** How many fields this use says differently. */
export function countOverrides(draft: ISummon, use: TUse): number {
  const override = draft.overrides?.[use];
  if (!override) return 0;
  const texts = (['summary', 'description', 'role'] as const).filter(
    (key) => override[key]
  ).length;
  return Object.values(override.forms ?? {}).reduce(
    (total, form) => total + countFormOverride(form),
    texts
  );
}

export const countFormOverride = (form: IFormOverride | undefined) =>
  form
    ? LEAVES.filter((leaf) => !isNone(getLeaf(form.sheet, leaf))).length +
      (form.description ? 1 : 0) +
      (form.image ? 1 : 0)
    : 0;

// ── Branches ───────────────────────────────────────────────────────────────

/** The change, but a form never stops being hidden without being told. */
function stillHidden(draft: ISummon, next: ISummon, formId: string): ISummon {
  const was = hiddenFormIds(draft.forms);
  if (!was.has(formId) || hiddenFormIds(next.forms).has(formId)) return next;
  return {
    ...next,
    forms: next.forms.map((f) =>
      f.id === formId ? { ...f, hidden: true } : f
    ),
  };
}

const changed = (
  draft: ISummon,
  formId: string,
  change: (form: ISummonForm) => ISummonForm
) =>
  stillHidden(
    draft,
    {
      ...draft,
      forms: draft.forms.map((f) => (f.id === formId ? change(f) : f)),
    },
    formId
  );

/** Main line (empty) or a branch, which starts from the line's previous form. */
export function setVariant(
  draft: ISummon,
  formId: string,
  variant: TFormVariant | ''
): ISummon {
  return changed(draft, formId, (form) => {
    const next = { ...form };
    if (!variant) {
      delete next.variant;
      delete next.parentId;
      return next;
    }
    const index = draft.forms.findIndex((f) => f.id === formId);
    const origin =
      form.parentId ??
      draft.forms
        .slice(0, index)
        .filter((f) => !f.parentId)
        .pop()?.id;
    delete next.stage;
    return { ...next, variant, ...(origin ? { parentId: origin } : {}) };
  });
}

export const setOriginForm = (
  draft: ISummon,
  formId: string,
  parentId: string
) => changed(draft, formId, (form) => put(form, 'parentId', parentId));

/** Visible texts that write the name of a hidden form. */
export function leaksOf(draft: ISummon, formId: string): string[] {
  const hidden = hiddenFormIds(draft.forms);
  const form = draft.forms.find((f) => f.id === formId);
  const name = fold(form?.name ?? '').trim();
  if (!name || !hidden.has(formId)) return [];
  const visible = draft.forms.filter((f) => !hidden.has(f.id));
  if (visible.some((f) => fold(f.name ?? '').trim() === name)) return [];
  const seen = (ids: string[] | undefined) =>
    !ids?.length || ids.some((id) => !hidden.has(id));

  const texts: [string, (string | undefined)[]][] = [
    ['Título', [draft.title]],
    ['Papel', [draft.role]],
    ['Habitat', [draft.habitat]],
    ['Resumo', [draft.summary]],
    ['Descrição completa', [draft.description]],
    [
      'Alimentação',
      [
        draft.diet?.type,
        draft.diet?.notes,
        ...[
          ...(draft.diet?.accepted ?? []),
          ...(draft.diet?.preferred ?? []),
          ...(draft.diet?.unsuitable ?? []),
        ].flatMap((food) => [food.name, food.note]),
      ],
    ],
    ...(['drops', 'products'] as const).map(
      (key): [string, (string | undefined)[]] => [
        key === 'drops' ? 'Drops' : 'Produção em vida',
        (draft[key] ?? [])
          .filter((y) => seen(y.formIds))
          .flatMap((y) => [y.name, y.conditions, y.chance]),
      ]
    ),
    ...draft.powers
      .filter((p) => seen(p.formIds))
      .map((p): [string, (string | undefined)[]] => [
        `Habilidade ${p.name}`,
        [p.name, p.summary, p.description, p.requirements, p.trigger],
      ]),
    ...USES.map((use): [string, (string | undefined)[]] => [
      `Textos só como ${use === 'animal' ? 'animal' : 'invocação'}`,
      [
        draft.overrides?.[use]?.summary,
        draft.overrides?.[use]?.description,
        draft.overrides?.[use]?.role,
        ...visible.map(
          (f) => draft.overrides?.[use]?.forms?.[f.id]?.description
        ),
      ],
    ]),
    ...visible.map((f): [string, (string | undefined)[]] => [
      `Texto de ${f.name || 'forma sem nome'}`,
      [f.description],
    ]),
    ...visible.map((f): [string, (string | undefined)[]] => [
      `Como evolui, de ${f.name || 'forma sem nome'}`,
      [f.evolution],
    ]),
  ];
  return texts
    .filter(([, list]) => list.some((t) => t && fold(t).includes(name)))
    .map(([label]) => label);
}
