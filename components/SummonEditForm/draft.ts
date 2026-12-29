/**
 * The form holds the species in its stored shape, so what is not edited goes
 * back exactly as it was read. Pure: tested in node.
 */
import type {
  ISummon,
  ISummonForm,
  ISummoning,
  ISummonPower,
  ISummonSheet,
  ISummonUsage,
  ISummonView,
  IUseOverride,
  IFormOverride,
  TUse,
} from '../../db/summons/summon';
import { slugify } from '../../lib/raceDoc/text';
import { effectiveForm, type IEffectiveForm } from '../../lib/summon/resolve';
import { hiddenFormIds, lineageOf, originIndex } from '../../lib/summon/tree';
import { validateSummon, type ISummonError } from '../../lib/summon/validate';

type TRecord = Record<string, unknown>;

/** What the server owns; the validator refuses these. */
const SERVER_FIELDS = [
  '_id',
  '__v',
  'createdAt',
  'updatedAt',
  'originStatus',
  'formUsage',
  'monsters',
];

export function toDraft(summon: ISummon | ISummonView): ISummon {
  const copy = structuredClone(summon) as unknown as TRecord;
  for (const key of SERVER_FIELDS) delete copy[key];
  return copy as unknown as ISummon;
}

/** A draft that remembers the version it was read at, which saving sends. */
export const toEditable = (summon: ISummonView): ISummon => ({
  ...toDraft(summon),
  ...(summon.updatedAt ? { updatedAt: summon.updatedAt } : {}),
});

export const EMPTY_SUMMON: ISummon = {
  slug: '',
  name: '',
  status: 'draft',
  forms: [{ id: 'inicial', name: '', sheet: {} }],
  powers: [],
  levels: [],
};

/** A name the address of the origin cannot be made of. */
export const slugProblem = (name: string | undefined) =>
  name?.trim() && !slugify(name)
    ? 'Use ao menos uma letra ou um número no nome.'
    : undefined;

/** The same door the server uses, so both report the same paths. */
export const errorsOf = (draft: ISummon): ISummonError[] => {
  const result = validateSummon(toDraft(draft));
  let errors = result.ok ? [] : result.errors;
  // An empty class name misses both the address and the name: say it once.
  if (errors.some((e) => e.path === 'origin.classSlug')) {
    errors = errors.filter((e) => e.path !== 'origin.className');
  }
  const { className, archetypeName } = draft.origin ?? {};
  const forClass = slugProblem(className);
  if (forClass) {
    errors = [
      ...errors.filter((e) => e.path !== 'origin.classSlug'),
      { path: 'origin.className', message: forClass },
    ];
  }
  const forArchetype = slugProblem(archetypeName);
  if (forArchetype) {
    errors = [
      ...errors,
      { path: 'origin.archetypeName', message: forArchetype },
    ];
  }
  return errors;
};

export const newId = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

/** `object` with `key` set, or left out when there is nothing to keep. */
export function put<T extends object, K extends keyof T>(
  object: T,
  key: K,
  value: T[K] | undefined
): T {
  const next = { ...object };
  if (value === undefined || value === '') delete next[key];
  else next[key] = value;
  return next;
}

export const isEmpty = (value: object) => Object.keys(value).length === 0;

// ── Groups of a form ───────────────────────────────────────────────────────

export const SHEET_GROUPS = {
  attributes: { short: 'atributos', label: 'Atributos', keys: ['stats'] },
  combat: {
    short: 'PV, CA, deslocamento e tamanho',
    label: 'PV, CA, deslocamento e tamanho',
    keys: ['hp', 'ac', 'speed', 'size', 'area'],
  },
  saves: {
    short: 'salvaguardas',
    label: 'Salvaguardas',
    keys: ['savingThrows'],
  },
  skills: { short: 'perícias', label: 'Perícias', keys: ['skills'] },
  defenses: {
    short: 'defesas',
    label: 'Defesas, sentidos e idiomas',
    keys: ['defenses', 'senses', 'languages'],
  },
  entries: {
    short: 'traços e ações',
    label: 'Traços e ações escritos na ficha',
    keys: ['traits', 'actions', 'bonusActions', 'reactions'],
  },
} as const satisfies Record<
  string,
  { label: string; short: string; keys: readonly (keyof ISummonSheet)[] }
>;

export const SUMMONING_GROUPS = {
  activation: {
    label: 'Ativação e limites de uso',
    keys: ['activations', 'activationMode', 'trigger', 'limits'],
  },
  cost: { label: 'Custo de invocação', keys: ['costs'] },
  duration: { label: 'Duração', keys: ['duration'] },
  distance: {
    label: 'Onde aparece e distância máxima',
    keys: ['castRange', 'maxDistance'],
  },
  active: { label: 'Limite de criaturas ativas', keys: ['activeLimit'] },
  texts: {
    label: 'Comando, término e reinvocação',
    keys: [
      'requirements',
      'description',
      'dismissal',
      'turn',
      'endsWhen',
      'resummon',
    ],
  },
} as const satisfies Record<
  string,
  { label: string; keys: readonly (keyof ISummoning)[] }
>;

export type TSheetGroup = keyof typeof SHEET_GROUPS;
export type TSummoningGroup = keyof typeof SUMMONING_GROUPS;

/**
 * What marks a group as own when there is nothing to copy. A blank one the
 * validator drops: null stands for "nothing written yet".
 */
const BLANK: TRecord = {
  stats: {},
  hp: null,
  savingThrows: [],
  skills: [],
  defenses: {},
  activations: [],
  costs: [],
  duration: null,
  castRange: {},
  activeLimit: {},
  requirements: '',
  traits: [],
};

export const isOwn = (values: object | undefined, keys: readonly string[]) =>
  keys.some((key) => (values as TRecord | undefined)?.[key] !== undefined);

/** Groups that count as absent when every text in them is blank. */
const BLANKABLE = [
  'stats',
  'speed',
  'castRange',
  'maxDistance',
  'activeLimit',
  'resummon',
];

const isBlank = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && !value.trim());

const filledOnly = (value: object, drop = isBlank): TRecord =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => !drop(v)));

/** A sheet or summoning as the server will keep it. */
export function savedPart(part: object | undefined): TRecord {
  const values = filledOnly(part ?? {});
  for (const key of BLANKABLE) {
    if (!values[key]) continue;
    const inner = filledOnly(values[key] as object);
    if (isEmpty(inner)) delete values[key];
    else values[key] = inner;
  }
  return values;
}

/** Whether something in these keys is blank and will inherit again on save. */
export function hasBlank(
  values: object | undefined,
  keys: readonly string[]
): boolean {
  const saved = savedPart(values);
  return keys.some((key) => {
    const value = (values as TRecord | undefined)?.[key];
    if (value === undefined) return false;
    if (saved[key] === undefined) return true;
    return key === 'resummon' && Object.values(value as object).some(isBlank);
  });
}

const savedForm = (form: ISummonForm): ISummonForm => {
  const next = { ...form, sheet: savedPart(form.sheet) };
  const summoning = savedPart(form.summoning);
  if (isEmpty(summoning)) delete next.summoning;
  else next.summoning = summoning;
  if (isBlank(next.image)) delete next.image;
  return next;
};

/** The species as it will read after saving: blank is absent. */
export function asSaved(draft: ISummon): ISummon {
  const next = { ...draft, forms: draft.forms.map(savedForm) };
  const summoning = savedPart(draft.summoning);
  if (isEmpty(summoning)) delete next.summoning;
  else next.summoning = summoning as unknown as ISummoning;
  return next;
}

const isNothing = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (typeof value === 'object' && isEmpty(value as object));

/** The species has nothing to inherit from: there, blank is only absent. */
export function compactSummoning(
  summoning: Partial<ISummoning> | undefined
): ISummoning | undefined {
  const values = filledOnly(summoning ?? {}, isNothing);
  if (values.resummon) {
    const inner = filledOnly(values.resummon as object, isNothing);
    if (isEmpty(inner)) delete values.resummon;
    else values.resummon = inner;
  }
  return isEmpty(values) ? undefined : (values as ISummoning);
}

/** What form `index` would show for what it does not set itself. */
export function inheritedBy(draft: ISummon, index: number) {
  const saved = asSaved(draft);
  const bare: ISummonForm = { ...saved.forms[index], sheet: {} };
  delete bare.summoning;
  delete bare.image;
  const before = effectiveForm(
    { ...saved, forms: saved.forms.map((f, i) => (i === index ? bare : f)) },
    bare.id
  );
  return {
    sheet: (before?.sheet ?? {}) as Partial<ISummonSheet>,
    summoning: (before?.summoning ?? {}) as Partial<ISummoning>,
    image: before?.image,
  };
}

const withForm = (
  draft: ISummon,
  index: number,
  change: (form: ISummonForm) => ISummonForm
): ISummon => ({
  ...draft,
  forms: draft.forms.map((form, i) => (i === index ? change(form) : form)),
});

export const patchForm = withForm;

/** "Próprio" copies what is on screen; "Herdado" drops the form's values. */
export function setGroupOwn(
  draft: ISummon,
  index: number,
  part: 'sheet' | 'summoning',
  keys: readonly string[],
  own: boolean
): ISummon {
  const source = inheritedBy(draft, index)[part] as TRecord;
  return withForm(draft, index, (form) => {
    const values: TRecord = { ...(form[part] as TRecord | undefined) };
    for (const key of keys) {
      // What the form already says is not overwritten.
      if (!own) delete values[key];
      else if (values[key] === undefined && source[key] !== undefined) {
        values[key] = structuredClone(source[key]);
      }
    }
    if (own && !isOwn(values, keys)) {
      // `in`, not `??`: a null here is the blank the validator accepts.
      values[keys[0]] = keys[0] in BLANK ? structuredClone(BLANK[keys[0]]) : '';
    }
    if (part === 'sheet') return { ...form, sheet: values };
    const next = { ...form };
    if (isEmpty(values)) delete next.summoning;
    else next.summoning = values as Partial<ISummoning>;
    return next;
  });
}

// ── Adding, removing and reordering ────────────────────────────────────────

/** A record that lists `from` lists `id` too. */
const following = <T extends { formIds?: string[] }>(
  records: T[],
  from: string | undefined,
  id: string
) =>
  records.map((record) =>
    from && record.formIds?.includes(from)
      ? { ...record, formIds: [...record.formIds, id] }
      : record
  );

/** With `parentId`, a branch of that form; without, the main line goes on. */
export function addForm(
  draft: ISummon,
  id = newId('forma'),
  parentId?: string
): ISummon {
  const origin = draft.forms
    .filter((f) => (parentId ? f.id === parentId : !f.parentId))
    .pop();
  return {
    ...draft,
    forms: [
      ...draft.forms,
      {
        id,
        name: '',
        ...(origin?.level ? { level: Math.min(20, origin.level + 1) } : {}),
        sheet: {},
        ...(parentId ? { parentId } : {}),
      },
    ],
    // The new form starts equal to its origin, abilities and yields included.
    powers: following(draft.powers, origin?.id, id),
    ...(draft.drops ? { drops: following(draft.drops, origin?.id, id) } : {}),
    ...(draft.products
      ? { products: following(draft.products, origin?.id, id) }
      : {}),
  };
}

const PART_NAMES: Record<string, string> = {
  stats: 'atributos',
  hp: 'PV',
  ac: 'CA',
  speed: 'deslocamento',
  size: 'tamanho',
  area: 'área',
  savingThrows: 'salvaguardas',
  skills: 'perícias',
  defenses: 'defesas',
  senses: 'sentidos',
  languages: 'idiomas',
  activations: 'ativação',
  activationMode: 'ativação',
  trigger: 'gatilho',
  costs: 'custo de invocação',
  limits: 'limites de uso',
  duration: 'duração',
  castRange: 'distância ao surgir',
  maxDistance: 'distância máxima',
  activeLimit: 'limite ativo',
  requirements: 'requisitos',
  turn: 'comando',
  dismissal: 'dispensar',
  endsWhen: 'término',
  resummon: 'reinvocação',
  description: 'outras regras da invocação',
  traits: 'traços',
  actions: 'ações',
  bonusActions: 'ações bônus',
  reactions: 'reações',
};

/** Keys whose "nothing" can be written down, so it is kept by writing it. */
const EMPTY_VALUES: Record<string, () => unknown> = {
  activations: () => [],
  costs: () => [],
  limits: () => [],
  savingThrows: () => [],
  skills: () => [],
  languages: () => [],
  defenses: () => ({}),
  senses: () => ({}),
  traits: () => [],
  actions: () => [],
  bonusActions: () => [],
  reactions: () => [],
};

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => same((a as TRecord)[k], (b as TRecord)[k]))
  );
};

/** What one form reads as, once saved. */
const shownAs = (draft: ISummon, forms: ISummonForm[], id: string) =>
  effectiveForm(asSaved({ ...draft, forms }), id) as IEffectiveForm;

const shownById = (draft: ISummon) =>
  new Map(
    draft.forms.map((f) => [f.id, shownAs(draft, draft.forms, f.id)] as const)
  );

/** The forms of a line whose sheet comes from the Bestiary. */
const bestiaryIn = (line: ISummonForm[]) =>
  line
    .filter((f) => f.monster?.useSheet)
    .map((f) => f.id)
    .join();

/**
 * The forms in a new order (or without or with one of them), each still showing
 * what `shown` says: what would change, whether it came from another form or
 * from the species, is copied into the form. What a form did not have cannot
 * always be kept away, so it is reported instead.
 */
function keepingValues(
  draft: ISummon,
  next: ISummonForm[],
  shown: Map<string, IEffectiveForm>,
  hidden = hiddenFormIds(draft.forms)
) {
  const forms: ISummonForm[] = [];
  const notes: string[] = [];
  for (const original of next) {
    const old = shown.get(original.id) as IEffectiveForm;
    const now = shownAs(draft, [...forms, original], original.id);
    // A sheet that follows the Bestiary is not in the draft: writing what it
    // shows would cover the live one, so only the staff can check it.
    const follows = !!original.monster?.useSheet;
    const gained: string[] = [];
    let form = original;
    const write = (
      part: 'sheet' | 'summoning',
      key: string,
      value: unknown
    ) => {
      form = {
        ...form,
        [part]: { ...form[part], [key]: structuredClone(value) },
      };
    };

    const parts = follows
      ? (['summoning'] as const)
      : (['sheet', 'summoning'] as const);
    for (const part of parts) {
      const was = (old[part] ?? {}) as TRecord;
      const is = (now[part] ?? {}) as TRecord;
      for (const key of new Set([...Object.keys(was), ...Object.keys(is)])) {
        if (same(was[key], is[key])) continue;
        const empty = EMPTY_VALUES[key];
        if (key === 'resummon') {
          // Three texts, inherited one by one.
          const wasTexts = (was[key] ?? {}) as TRecord;
          const isTexts = (is[key] ?? {}) as TRecord;
          const texts: TRecord = {};
          for (const field of Object.keys({ ...wasTexts, ...isTexts })) {
            if (wasTexts[field] === isTexts[field]) continue;
            if (wasTexts[field] === undefined) gained.push(PART_NAMES[key]);
            else texts[field] = wasTexts[field];
          }
          if (!isEmpty(texts)) {
            write(part, key, {
              ...(form.summoning?.resummon ?? {}),
              ...texts,
            });
          }
        } else if (was[key] !== undefined) {
          write(part, key, was[key]);
        } else if (!empty) {
          gained.push(PART_NAMES[key] ?? key);
        } else if (!same(is[key], empty())) {
          write(part, key, empty());
        }
      }
    }
    if (!follows && old.image !== now.image) {
      if (old.image) form = { ...form, image: old.image };
      else gained.push('imagem');
    }
    if (gained.length) {
      notes.push(
        `${form.name || 'A forma sem nome'} passou a herdar ${[...new Set(gained)].join(', ')}, que não tinha.`
      );
    }
    const name = form.name || 'A forma sem nome';
    const at = draft.forms.findIndex((f) => f.id === form.id);
    if (
      at >= 0 &&
      bestiaryIn(lineageOf(draft.forms, at)) !==
        bestiaryIn(lineageOf([...forms, form], forms.length))
    ) {
      notes.push(
        `${name} mudou de origem em relação a uma ficha do Bestiário: confira o que ela mostra.`
      );
    }
    // Reordering or removing never reveals a form.
    const covered = hiddenFormIds([...forms, form]).has(form.id);
    if (hidden.has(form.id) && !covered) {
      form = { ...form, hidden: true };
      notes.push(`${name} foi marcada como oculta, para continuar escondida.`);
    } else if (!hidden.has(form.id) && covered) {
      notes.push(`${name} passou a ficar oculta, por vir de uma forma oculta.`);
    }
    forms.push(form);
  }
  return { forms, notes };
}

export function moveForm(draft: ISummon, index: number, step: -1 | 1) {
  const next = [...draft.forms];
  const [first, second] = [next[index], next[index + step]];
  if (first.parentId === second.id || second.parentId === first.id) {
    return {
      draft,
      notes: ['Uma forma não pode vir antes da forma de que ela se origina.'],
    };
  }
  [next[index], next[index + step]] = [second, first];
  const { forms, notes } = keepingValues(draft, next, shownById(draft));
  return { draft: { ...draft, forms }, notes };
}

type TYields = 'drops' | 'products';
const YIELDS: TYields[] = ['drops', 'products'];
const USES: TUse[] = ['summon', 'animal'];

/** What a removal took away, so that it can be undone before saving. */
export interface IRemoval {
  form: ISummonForm;
  index: number;
  /** What the form read as when it was removed. */
  shown: IEffectiveForm;
  /** It was hidden, by its own mark or its origin's. */
  hidden: boolean;
  /** Ids of the abilities that listed the form. */
  powerIds: string[];
  yieldIds: Record<TYields, string[]>;
  /** What each use said about the form. */
  overrides: Partial<Record<TUse, IFormOverride>>;
  /** The next of the main line as it was and as the removal left it. */
  neighbour?: { before: ISummonForm; after: ISummonForm };
}

export type TRemoveResult =
  | { ok: false; reason: string }
  | { ok: true; draft: ISummon; removal: IRemoval; notes: string[] };

/** The overrides with the entry of `formId` set, or taken out. */
function withOverride(
  overrides: ISummon['overrides'],
  formId: string,
  taken: IRemoval['overrides']
): ISummon['overrides'] {
  const next: NonNullable<ISummon['overrides']> = { ...overrides };
  for (const use of USES) {
    const override: IUseOverride = { ...next[use] };
    const forms = { ...override.forms };
    const back = taken[use];
    if (back) forms[formId] = back;
    else delete forms[formId];
    if (isEmpty(forms)) delete override.forms;
    else override.forms = forms;
    if (isEmpty(override)) delete next[use];
    else next[use] = override;
  }
  return isEmpty(next) ? undefined : next;
}

/** `usage`: links per form id, so that a form in use is refused at once. */
export function removeForm(
  draft: ISummon,
  index: number,
  usage: Record<string, number> = {}
): TRemoveResult {
  const form = draft.forms[index];
  if (draft.forms.length === 1) {
    return { ok: false, reason: 'A espécie precisa de pelo menos uma forma.' };
  }
  const links = usage[form.id] ?? 0;
  if (links) {
    return {
      ok: false,
      reason: `Esta forma não pode ser removida: ${links === 1 ? '1 vínculo a usa' : `${links} vínculos a usam`}. Antes, troque a forma ${links === 1 ? 'dele' : 'deles'} ou desvincule na gaveta do jogador.`,
    };
  }
  const branches = draft.forms.filter((f) => f.parentId === form.id);
  if (branches.length) {
    const names = branches.map((f) => f.name || 'forma sem nome').join(', ');
    return {
      ok: false,
      reason: `Outras formas se originam desta: ${names}. Remova-as ou mude a origem delas antes.`,
    };
  }
  const isOnly = (r: { formIds?: string[] }) =>
    !!r.formIds?.length && r.formIds.every((id) => id === form.id);
  const only = draft.powers.filter(isOnly);
  if (only.length) {
    const names = only.map((p) => p.name || 'habilidade sem nome').join(', ');
    return {
      ok: false,
      reason: `Só esta forma tem: ${names}. Marque outra forma na habilidade ou remova a habilidade antes.`,
    };
  }
  const yields = YIELDS.flatMap((key) => (draft[key] ?? []).filter(isOnly));
  if (yields.length) {
    return {
      ok: false,
      reason: `Só esta forma dá: ${yields.map((y) => y.name).join(', ')}. Mude as formas desses itens ou remova-os antes.`,
    };
  }
  const shown = shownById(draft);
  const hidden = hiddenFormIds(draft.forms);
  const { forms, notes } = keepingValues(
    draft,
    draft.forms.filter((_, i) => i !== index),
    shown,
    hidden
  );
  const before = form.parentId
    ? undefined
    : draft.forms.find((f, i) => i > index && !f.parentId);

  const listing = (records: { id: string; formIds?: string[] }[] = []) =>
    records.filter((r) => r.formIds?.includes(form.id)).map((r) => r.id);
  const without = <T extends { formIds?: string[] }>(records: T[]) =>
    records.map((r) =>
      r.formIds?.includes(form.id)
        ? { ...r, formIds: r.formIds.filter((id) => id !== form.id) }
        : r
    );
  const next: ISummon = { ...draft, forms, powers: without(draft.powers) };
  if (draft.drops) next.drops = without(draft.drops);
  if (draft.products) next.products = without(draft.products);

  const overrides: IRemoval['overrides'] = {};
  for (const use of USES) {
    const taken = draft.overrides?.[use]?.forms?.[form.id];
    if (taken) overrides[use] = taken;
  }
  if (!isEmpty(overrides)) {
    const rest = withOverride(draft.overrides, form.id, {});
    if (rest) next.overrides = rest;
    else delete next.overrides;
  }

  return {
    ok: true,
    notes,
    removal: {
      form,
      index,
      shown: shown.get(form.id) as IEffectiveForm,
      hidden: hidden.has(form.id),
      powerIds: listing(draft.powers),
      yieldIds: {
        drops: listing(draft.drops),
        products: listing(draft.products),
      },
      overrides,
      ...(before
        ? {
            neighbour: {
              before,
              after: forms.find((f) => f.id === before.id) as ISummonForm,
            },
          }
        : {}),
    },
    draft: next,
  };
}

/**
 * The removed form comes back reading as it did, and the others keep reading
 * as they do now, even if they were reordered in between.
 */
export function undoRemoval(draft: ISummon, removal: IRemoval) {
  const { form, index, powerIds, yieldIds, neighbour } = removal;
  const restored = draft.forms.map((f) =>
    neighbour && f === neighbour.after ? neighbour.before : f
  );
  // A branch never comes back before its origin, wherever that went.
  const origin = originIndex([...restored, form], restored.length);
  const at = form.parentId ? Math.max(index, origin + 1) : index;
  restored.splice(Math.min(at, restored.length), 0, form);
  const shown = shownById(draft).set(form.id, removal.shown);
  const hidden = hiddenFormIds(draft.forms);
  if (removal.hidden) hidden.add(form.id);
  const { forms, notes } = keepingValues(draft, restored, shown, hidden);

  const relisted = <T extends { id: string; formIds?: string[] }>(
    records: T[],
    ids: string[]
  ) =>
    records.map((r) =>
      ids.includes(r.id) && r.formIds
        ? {
            ...r,
            formIds: forms
              .map((f) => f.id)
              .filter((id) => id === form.id || r.formIds?.includes(id)),
          }
        : r
    );
  const next: ISummon = {
    ...draft,
    forms,
    powers: relisted(draft.powers, powerIds),
  };
  if (draft.drops) next.drops = relisted(draft.drops, yieldIds.drops);
  if (draft.products) {
    next.products = relisted(draft.products, yieldIds.products);
  }
  if (!isEmpty(removal.overrides)) {
    next.overrides = withOverride(draft.overrides, form.id, removal.overrides);
  }
  return { notes, draft: next };
}

/** Null when the ability would be left without any form. */
export function setPowerForm(
  draft: ISummon,
  powerIndex: number,
  formId: string,
  has: boolean
): ISummon | null {
  const power = draft.powers[powerIndex];
  const all = draft.forms.map((f) => f.id);
  const current = power.formIds?.length ? power.formIds : all;
  const wanted = all.filter((id) =>
    id === formId ? has : current.includes(id)
  );
  if (!wanted.length) return null;
  const next = { ...power };
  if (wanted.length === all.length) delete next.formIds;
  else next.formIds = wanted;
  return {
    ...draft,
    powers: draft.powers.map((p, i) => (i === powerIndex ? next : p)),
  };
}

// ── Activations of an ability ──────────────────────────────────────────────

const SPENDS_NOTHING = ['conditional', 'free', 'passive'];

const kindsOf = (usage: ISummonUsage) =>
  (usage.activations ?? []).map((a) => a.kind);

/**
 * The ability with the activations of `usage`. With `suggest` (who spends the
 * action was never chosen nor stored) a change of kind also proposes it.
 */
export function withActivations(
  power: ISummonPower,
  usage: ISummonUsage,
  suggest: boolean
): ISummonPower {
  const next = { ...power };
  if (usage.activations?.length) next.activations = usage.activations;
  else delete next.activations;
  if (usage.activationMode) next.activationMode = usage.activationMode;
  else delete next.activationMode;

  const kinds = kindsOf(next);
  if (!suggest || !kinds.length || same(kinds, kindsOf(power))) return next;
  // Passive and conditional ones spend nobody's action.
  if (kinds.every((kind) => SPENDS_NOTHING.includes(kind))) {
    return { ...next, actor: 'none' };
  }
  return next.actor === 'none' ? { ...next, actor: 'summoner' } : next;
}

// ── Unsaved changes ────────────────────────────────────────────────────────

const withoutEmpty = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, v]) => !(v && typeof v === 'object' && isEmpty(v))
    )
  ) as T;

/** The draft without the differences saving would not keep. */
function comparable(draft: ISummon) {
  const saved = toDraft(asSaved(draft));
  return {
    ...saved,
    // The initial form has nothing to inherit: empty there is absent.
    forms: saved.forms.map((form, i) =>
      i ? form : { ...form, sheet: withoutEmpty(form.sheet) }
    ),
    powers: (saved.powers ?? []).map((power) => ({
      ...power,
      costs: power.costs?.length ? power.costs : null,
      limits: power.limits?.length ? power.limits : null,
    })),
    ...(saved.summoning
      ? { summoning: compactSummoning(saved.summoning) ?? null }
      : {}),
  };
}

export const isDirty = (draft: ISummon, opened: ISummon) =>
  draft !== opened && !same(comparable(draft), comparable(opened));

// ── Whole numbers with a sign ──────────────────────────────────────────────

/** What was typed, from -99 to 99; null when the key is to be ignored. */
export function readSigned(typed: string) {
  const text = typed.replace('−', '-').replace('+', '').trim();
  if (!/^-?\d{0,2}$/.test(text)) return null;
  return {
    text,
    value: text === '' || text === '-' ? undefined : Number(text),
  };
}

// ── Where an error is ──────────────────────────────────────────────────────

/** "Formas, Guardião: …" for a path such as `forms[1].sheet.hp.formula`. */
export function placeOf(draft: ISummon, path: string): string {
  const [, root, at] = /^([a-zA-Z]+)(?:\[(\d+)\])?/.exec(path) ?? [];
  const i = Number(at);
  if (root === 'forms') {
    return at ? `Forma ${draft.forms[i]?.name || i + 1}` : 'Formas';
  }
  if (root === 'powers') {
    return at ? `Habilidade ${draft.powers[i]?.name || i + 1}` : 'Habilidades';
  }
  if (root === 'levels') return 'Progressão';
  if (root === 'categories') return 'Usos da espécie';
  if (root === 'origin') return 'Origem';
  if (root === 'summoning') return 'Invocação';
  if (root === 'diet') return 'Alimentação';
  if (root === 'drops') return 'Drops';
  if (root === 'products') return 'Produção em vida';
  if (root === 'overrides') return 'Sobrescritas por uso';
  return 'Identidade';
}

/** The path itself, then each of its parents. */
export const parentsOf = (path: string) => {
  const parts: string[] = [];
  let current = path;
  while (current) {
    parts.push(current);
    current = current.replace(/(\.[^.[\]]+|\[\d+\])$|^[^.[\]]+$/, '');
  }
  return parts;
};
