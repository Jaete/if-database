/**
 * Batch import of spells and talents: validation and planning, no database.
 * Records are matched by `_id`, then slug, so sheet links survive. Only the
 * fields present in the file are written; nothing is ever removed.
 */
import { COMPENDIUM_STATUSES } from '../db/compendium/fields';

export type TCompendiumKind = 'spells' | 'talents';

export type TRecord = Record<string, unknown>;

export interface IImportPlan {
  create: TRecord[];
  update: { id: string; slug: string; set: TRecord }[];
  unchanged: number;
  errors: string[];
  /** Every record the file names, changed or not. */
  slugs: string[];
}

export interface IImportContext {
  slugOf: (name: string) => string;
  /** Class slug → its archetypes. */
  classes: Map<string, { id: string; name?: string }[]>;
}

type TCheck = (value: unknown) => boolean;

const isObject = (v: unknown): v is TRecord =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const text: TCheck = (v) => typeof v === 'string';
const bool: TCheck = (v) => typeof v === 'boolean';
const num: TCheck = (v) => typeof v === 'number' && Number.isFinite(v);
const oneOf =
  (...values: string[]): TCheck =>
  (v) =>
    values.includes(v as string);
const listOf =
  (item: TCheck): TCheck =>
  (v) =>
    Array.isArray(v) && v.every(item);
const shape =
  (required: Record<string, TCheck>): TCheck =>
  (v) =>
    isObject(v) &&
    Object.entries(required).every(([key, check]) => check(v[key]));

const LEAVES: Record<string, TCheck> = {
  race: shape({ anyOf: listOf(shape({ race: text })) }),
  level: shape({ min: num }),
  archetype: shape({ id: text }),
  power: shape({ id: text }),
  choice: shape({ set: text }),
  size: shape({ text }),
  text: shape({ text }),
  talent: shape({ slug: text }),
  attribute: shape({ attribute: text, min: num }),
  class: shape({ slug: text }),
  skill: shape({ name: text }),
};

const requirement: TCheck = (v) => {
  if (!isObject(v)) return false;
  const group = v.all ?? v.any;
  if (group !== undefined) {
    return Array.isArray(group) && group.length > 0 && group.every(requirement);
  }
  return LEAVES[v.kind as string]?.(v) ?? false;
};

const SHARED: Record<string, TCheck> = {
  name: text,
  slug: text,
  status: oneOf(...COMPENDIUM_STATUSES),
  summary: text,
  description: text,
  activations: listOf(
    shape({
      kind: oneOf(
        'standard',
        'bonus',
        'reaction',
        'movement',
        'full',
        'combined',
        'passive',
        'conditional',
        'free',
        'narrative'
      ),
    })
  ),
  activationMode: oneOf('or', 'and'),
  activationVariesBy: text,
  feature: bool,
  costs: listOf(shape({ text })),
  trigger: text,
  duration: text,
  range: text,
  limits: listOf(shape({ max: num, per: text })),
  limitNote: text,
  concentration: bool,
  values: listOf(shape({ id: text, label: text })),
  sourceUrl: text,
};

const FIELDS: Record<TCompendiumKind, Record<string, TCheck>> = {
  spells: {
    ...SHARED,
    circle: (v) => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 9,
    school: text,
    schools: listOf(text),
    elements: listOf(text),
    functions: listOf(text),
    access: listOf(shape({ classSlug: text })),
    classes: text,
    classIds: listOf(text),
    castingTime: text,
    components: text,
    target: text,
    area: text,
    effect: text,
    save: text,
    spellResistance: text,
    use: text,
    image: text,
    mpCost: (v) => num(v) && Number(v) >= 0,
    protection: bool,
  },
  talents: {
    ...SHARED,
    category: text,
    classSlug: text,
    source: text,
    prerequisites: text,
    requirements: requirement,
    benefit: text,
    normal: text,
    special: text,
    slotIncrease: text,
    costIncrease: shape({ text }),
    stackable: bool,
  },
};

/** Written by the database; accepted in the file and left alone. */
const IGNORED = ['_id', '__v', 'createdAt', 'updatedAt', 'importedAt'];

/** Key order must not make equal values differ. */
const stable = (v: unknown): string =>
  JSON.stringify(v, (_, value) =>
    isObject(value) ? Object.fromEntries(Object.entries(value).sort()) : value
  );

/** The stored entries first, then the ones that are new. */
function mergeAccess(stored: unknown, incoming: unknown[]): unknown[] {
  const merged = new Map<string, unknown>();
  for (const item of [
    ...((stored ?? []) as TRecord[]),
    ...(incoming as TRecord[]),
  ]) {
    const key = `${item.classSlug}/${item.archetypeId ?? ''}`;
    if (!merged.has(key)) merged.set(key, item);
  }
  return [...merged.values()];
}

export function planImport(
  kind: TCompendiumKind,
  entries: unknown,
  existing: TRecord[],
  context: IImportContext
): IImportPlan {
  const plan: IImportPlan = {
    create: [],
    update: [],
    unchanged: 0,
    errors: [],
    slugs: [],
  };
  if (!Array.isArray(entries)) {
    plan.errors.push('O arquivo precisa ser uma lista JSON.');
    return plan;
  }

  const byId = new Map(existing.map((doc) => [String(doc._id), doc]));
  const bySlug = new Map(existing.map((doc) => [String(doc.slug), doc]));
  const seen = new Set<string>();

  entries.forEach((entry, index) => {
    if (!isObject(entry)) {
      plan.errors.push(`#${index + 1}: não é um objeto.`);
      return;
    }
    const label = String(entry.name ?? entry.slug ?? `#${index + 1}`);
    const problems: string[] = [];
    const data: TRecord = {};

    for (const [key, value] of Object.entries(entry)) {
      if (IGNORED.includes(key) || value === null) continue;
      const check = FIELDS[kind][key];
      if (!check) problems.push(`campo desconhecido "${key}"`);
      else if (!check(value)) problems.push(`valor inválido em "${key}"`);
      else data[key] = value;
    }

    if (Array.isArray(data.access) && !problems.length) {
      // An archetype may be written by name; its id is what is stored.
      data.access = (data.access as TRecord[]).map((item) => {
        const archetypes = context.classes.get(String(item.classSlug));
        if (!archetypes) {
          problems.push(`classe inexistente "${item.classSlug}"`);
          return item;
        }
        if (!item.archetypeId) return item;
        const wanted = context.slugOf(String(item.archetypeId));
        const found = archetypes.find(
          (x) =>
            x.id === item.archetypeId || context.slugOf(x.name ?? '') === wanted
        );
        if (!found) {
          problems.push(`arquétipo inexistente "${item.archetypeId}"`);
          return item;
        }
        return { ...item, archetypeId: found.id };
      });
    }

    let doc: TRecord | undefined;
    if (entry._id) {
      doc = byId.get(String(entry._id));
      if (!doc) problems.push('_id não encontrado');
    } else {
      const slug = String(data.slug ?? context.slugOf(String(data.name ?? '')));
      doc = bySlug.get(slug);
      // Talents repeated across categories carry a suffix in the slug.
      if (!doc && !data.slug) {
        const named = existing.filter(
          (d) => context.slugOf(String(d.name ?? '')) === slug
        );
        if (named.length === 1) doc = named[0];
        if (named.length > 1) problems.push('nome repetido: informe o "Slug"');
      }
    }

    // A renamed record keeps its slug: links may point at it.
    const slug = doc
      ? String(doc.slug)
      : String(data.slug ?? context.slugOf(String(data.name ?? '')));
    if (!slug) problems.push('sem nome');
    if (doc && data.slug && data.slug !== doc.slug) {
      problems.push('o slug de um registro existente não muda');
    }
    if (seen.has(slug)) problems.push(`repetido no arquivo (${slug})`);
    seen.add(slug);
    if (!doc) {
      if (!data.name) problems.push('registro novo sem "name"');
      if (kind === 'spells' && data.circle === undefined) {
        problems.push('magia nova sem "circle"');
      }
    }

    if (problems.length > 0) {
      plan.errors.push(`${label}: ${problems.join('; ')}.`);
    } else if (!doc) {
      plan.create.push({ status: 'draft', ...data, slug });
    } else {
      const current = doc;
      // A file adds authorisations: the ones it leaves out stay.
      if (Array.isArray(data.access)) {
        data.access = mergeAccess(current.access, data.access);
      }
      const set = Object.fromEntries(
        Object.entries(data).filter(
          ([key, value]) => stable(current[key]) !== stable(value)
        )
      );
      if (Object.keys(set).length === 0) plan.unchanged++;
      else plan.update.push({ id: String(doc._id), slug, set });
    }
  });

  plan.slugs = [...seen].filter(Boolean);
  return plan;
}
