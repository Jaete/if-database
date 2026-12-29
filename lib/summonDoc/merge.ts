/**
 * A sheet over a registered species. The sheet wins for what it says; address,
 * status, images, ids and everything it does not bring stay. Nothing is
 * removed: what the sheet lacks is kept and reported. Pure.
 */
import type {
  IDiet,
  ISummon,
  ISummonForm,
  ISummonLevel,
  ISummonOrigin,
  ISummonPower,
  ISummonSheet,
  ISummoning,
  IYield,
  TUse,
} from '../../db/summons/summon';
import { secretNames, unnamed } from '../../db/summons/redact';
import { fold, slugify } from '../raceDoc/text';
import { hiddenFormIds, lineageOf } from '../summon/tree';
import { usesOf } from '../summon/uses';
import type { ISummonDocRefs, ISummonDocResult } from './types';
import { createReport } from './warnings';

/** The registered species the sheet names, by its address. */
export function findSummonMatch<T extends Pick<ISummon, 'slug' | 'name'>>(
  summons: T[],
  name: string
): T | undefined {
  const slug = slugify(name);
  if (!slug) return undefined;
  return (
    summons.find((s) => s.slug === slug) ??
    summons.find((s) => slugify(s.name) === slug)
  );
}

const WHERE = 'Atualização';

/** Groups completed key by key, so what the sheet omits is not lost. */
const NESTED = ['stats', 'hp', 'ac', 'speed', 'defenses', 'senses', 'resummon'];

function overlay<T extends object>(old: T | undefined, next: T | undefined): T {
  const out = { ...old } as Record<string, unknown>;
  for (const [key, value] of Object.entries(next ?? {})) {
    if (value === undefined || (Array.isArray(value) && !value.length))
      continue;
    out[key] = NESTED.includes(key)
      ? { ...(out[key] as object | undefined), ...(value as object) }
      : value;
  }
  // A way of combining belongs to the activations it came with.
  const sheet = next as { activations?: unknown[]; activationMode?: unknown };
  if (sheet?.activations?.length && !sheet.activationMode) {
    delete out.activationMode;
  }
  return out as T;
}

const spends = (power: ISummonPower) =>
  !!power.activations?.some(
    (a) => !['conditional', 'free', 'passive'].includes(a.kind)
  );

const byName = <T extends { name: string }>(list: T[], name: string) =>
  list.find((item) => fold(item.name) === fold(name));

const freeId = (wanted: string, taken: Set<string>) => {
  let id = wanted;
  for (let n = 2; taken.has(id); n += 1) id = `${wanted}-${n}`;
  taken.add(id);
  return id;
};

function mergeOrigin(
  old: ISummonOrigin | undefined,
  next: ISummonOrigin | undefined
): ISummonOrigin | undefined {
  if (!next) return old;
  if (!old) return next;
  const same = (a?: string, b?: string) => !!a && !!b && fold(a) === fold(b);
  // The same class or archetype keeps the address it was registered with.
  const sameClass = !next.className || same(old.className, next.className);
  const sameArchetype =
    !next.archetypeName || same(old.archetypeName, next.archetypeName);
  const origin: ISummonOrigin = {
    ...old,
    ...(sameClass
      ? {}
      : { classSlug: next.classSlug, className: next.className }),
    ...(next.unlockLevel ? { unlockLevel: next.unlockLevel } : {}),
  };
  if (!sameClass) {
    delete origin.archetypeName;
    delete origin.archetypeSlug;
  }
  if (next.archetypeName && !(sameClass && sameArchetype)) {
    origin.archetypeName = next.archetypeName;
    origin.archetypeSlug = next.archetypeSlug;
  }
  return origin;
}

const FOOD_KEYS = ['accepted', 'preferred', 'unsuitable'] as const;

/** A list the sheet brings replaces; a food it does not mention stays. */
function mergeDiet(
  old: IDiet | undefined,
  next: IDiet | undefined,
  kept: (message: string, name: string) => void
): IDiet | undefined {
  if (!old || !next) return next ?? old;
  const out = overlay<IDiet>(old, next);
  const mentioned = new Set(
    FOOD_KEYS.flatMap((key) => next[key] ?? []).map((f) => fold(f.name))
  );
  for (const key of FOOD_KEYS) {
    const list = next[key];
    const before = old[key] ?? [];
    if (!list?.length) {
      // Moved to another list by the sheet: it must not stay in both.
      const stay = before.filter((f) => !mentioned.has(fold(f.name)));
      if (stay.length) out[key] = stay;
      else delete out[key];
      continue;
    }
    const known = FOOD_KEYS.flatMap((k) => old[k] ?? []);
    const stay = before.filter((f) => !mentioned.has(fold(f.name)));
    for (const food of stay) {
      kept('Alimento que não está no documento foi mantido.', food.name);
    }
    out[key] = [
      ...list.map((food) => overlay(byName(known, food.name), food)),
      ...stay,
    ];
  }
  return out;
}

interface IRecord {
  name: string;
  formIds?: string[];
}

/** Belongs to hidden forms only: readers never see it. */
type TConcealed = (record: IRecord) => boolean;

type TKept = (message: string, name: string) => void;

const SAME_NAME_APART =
  'Há no cadastro outro registro com este nome, com outra visibilidade (só em formas ocultas x em forma visível). Os dois não foram misturados: o do cadastro ficou como estava e o do documento entrou como novo.';

/**
 * Which record of the sheet updates which registered one, by name. One that
 * says its forms never matches across visibility, or a secret text would show;
 * one that says none leaves the registered forms, so it may match either.
 */
function pairByName<T extends IRecord>(
  old: T[],
  incoming: T[],
  concealed: TConcealed,
  alike: (record: T, next: T) => boolean,
  kept: TKept
): Map<T, T> {
  const pairs = new Map<T, T>();
  const used = new Set<T>();
  const named = (a: T, b: T) => fold(a.name) === fold(b.name);
  // The visible ones choose first.
  const order = [...old].sort(
    (a, b) => Number(concealed(a)) - Number(concealed(b))
  );
  for (const record of order) {
    const same = incoming.filter(
      (next) =>
        !used.has(next) &&
        named(next, record) &&
        (!next.formIds?.length || concealed(next) === concealed(record))
    );
    const found = same.find((next) => alike(record, next)) ?? same[0];
    if (!found) continue;
    used.add(found);
    pairs.set(record, found);
    if (!found.formIds?.length && concealed(record)) {
      kept(
        'O documento não diz as formas e o registro é só de formas ocultas: continua oculto. Confira.',
        record.name
      );
    }
  }
  for (const next of incoming) {
    if (used.has(next)) continue;
    if (old.some((o) => named(o, next) && concealed(o) !== concealed(next))) {
      kept(SAME_NAME_APART, next.name);
    }
  }
  return pairs;
}

const withFinalIds = <T extends IRecord>(
  list: T[],
  idOf: Map<string, string>
): T[] =>
  list.map((r) =>
    r.formIds ? { ...r, formIds: r.formIds.map((id) => idOf.get(id) ?? id) } : r
  );

/** Drops and products, by name; the same forms win over another record. */
function mergeYields(
  old: IYield[] | undefined,
  next: IYield[] | undefined,
  idOf: Map<string, string>,
  concealed: TConcealed,
  kept: TKept
): IYield[] | undefined {
  if (!next?.length) return old;
  const incoming = withFinalIds(next, idOf);
  const forms = (y: IYield) => [...(y.formIds ?? [])].sort().join();
  const pairs = pairByName(
    old ?? [],
    incoming,
    concealed,
    (a, b) => forms(a) === forms(b),
    kept
  );
  const merged = (old ?? []).map((record) => {
    const found = pairs.get(record);
    if (!found) {
      kept(
        'Drop ou recurso que não está no documento foi mantido.',
        record.name
      );
      return record;
    }
    return overlay(record, { ...found, id: record.id });
  });
  const used = new Set(pairs.values());
  const ids = new Set(merged.map((y) => y.id));
  for (const record of incoming) {
    if (!used.has(record)) {
      merged.push({ ...record, id: freeId(record.id, ids) });
    }
  }
  return merged;
}

export function mergeSummonDoc(
  doc: ISummon,
  current: ISummon,
  refs?: ISummonDocRefs
): ISummonDocResult {
  const report = createReport();
  const kept = (message: string, name: string) =>
    report.add(WHERE, message, name);

  // Forms, by name. Links of players point to their ids.
  const formIds = new Set(current.forms.map((f) => f.id));
  const idOf = new Map<string, string>();
  /** Matched doc form → registered form, to settle the branches after. */
  const paired: [ISummonForm, ISummonForm][] = [];
  const animal = !!doc.categories?.includes('animal');
  const forms: ISummonForm[] = current.forms.map((old) => {
    const next = byName(doc.forms, old.name);
    if (!next || idOf.has(next.id)) {
      kept(
        'Forma que não está no documento foi mantida como estava.',
        old.name
      );
      return old;
    }
    idOf.set(next.id, old.id);
    paired.push([next, old]);
    if (animal && old.variant && !next.variant) {
      kept(
        'O documento não diz o tipo desta forma: o do cadastro foi mantido.',
        old.name
      );
    }
    const said = { ...next };
    // Only what is written reveals, hides, moves or unlinks.
    if (refs?.unstatedHidden.includes(next.id)) delete said.hidden;
    delete said.parentId;
    if (
      said.monster &&
      refs?.unstatedSheet.includes(next.id) &&
      old.monster?.id === said.monster.id
    ) {
      said.monster = old.monster;
    }
    const summoning = overlay<Partial<ISummoning>>(
      old.summoning,
      next.summoning
    );
    return {
      ...overlay(old, {
        ...said,
        id: old.id,
        name: old.name,
        image: old.image ?? next.image,
        sheet: overlay<Partial<ISummonSheet>>(old.sheet, next.sheet),
      }),
      ...(Object.keys(summoning).length ? { summoning } : {}),
    };
  });
  for (const [at, next] of doc.forms.entries()) {
    if (idOf.has(next.id)) continue;
    const id = freeId(next.id, formIds);
    idOf.set(next.id, id);
    paired.push([next, { ...next, id, parentId: undefined }]);
    // The main line inherits in order: an animal form keeps the sheet's place.
    const later = animal
      ? doc.forms
          .slice(at + 1)
          .map((f) => forms.findIndex((one) => one.id === idOf.get(f.id)))
          .find((i) => i >= 0)
      : undefined;
    forms.splice(later ?? forms.length, 0, { ...next, id });
    kept(
      'Forma do documento sem outra de mesmo nome no cadastro: entrou como forma nova. Se for a mesma com outro nome, ajuste antes de salvar.',
      next.name || 'sem nome'
    );
  }

  // Branches, once every form has its final id.
  for (const [next, old] of paired) {
    const at = forms.findIndex((f) => f.id === idOf.get(next.id));
    const form = forms[at];
    const assumed = refs?.unstatedParent.includes(next.id);
    let parentId = old.parentId;
    if (next.parentId && !(assumed && (old.parentId || old.variant))) {
      parentId = idOf.get(next.parentId);
    }
    if (parentId && !forms.slice(0, at).some((f) => f.id === parentId)) {
      kept(
        'A origem desta forma vem depois dela no cadastro; confira "Evolui de".',
        form.name
      );
      parentId = old.parentId;
    }
    if (parentId) forms[at] = { ...form, parentId };
    else if (form.parentId) {
      const main = { ...form };
      delete main.parentId;
      forms[at] = main;
    }
  }

  // A new origin must not reveal what was hidden by coming from another.
  const before = hiddenFormIds(current.forms);
  const revealed = new Set(
    paired.filter(([next]) => next.hidden === false).map(([, old]) => old.id)
  );
  for (const [index, old] of current.forms.entries()) {
    if (!before.has(old.id) || hiddenFormIds(forms).has(old.id)) continue;
    if (lineageOf(current.forms, index).some((f) => revealed.has(f.id))) {
      continue;
    }
    const at = forms.findIndex((f) => f.id === old.id);
    forms[at] = { ...forms[at], hidden: true };
    kept(
      'A nova origem revelaria esta forma sem o documento dizer: ela continua oculta.',
      old.name
    );
  }

  // Visibility as it will be saved, so that a written reveal still matches.
  const hidden = hiddenFormIds(forms);
  const concealed: TConcealed = (record) =>
    !!record.formIds?.length && record.formIds.every((id) => hidden.has(id));

  // Abilities, by name.
  const powerIds = new Set(current.powers.map((p) => p.id));
  const incoming = withFinalIds(doc.powers, idOf);
  // Two of one name are told apart by the forms they belong to.
  const pairs = pairByName(
    current.powers,
    incoming,
    concealed,
    (old, next) => !!next.formIds?.some((id) => old.formIds?.includes(id)),
    kept
  );
  const powers: ISummonPower[] = current.powers.map((old) => {
    const next = pairs.get(old);
    if (!next) {
      kept(
        'Habilidade que não está no documento foi mantida como estava.',
        old.name
      );
      return old;
    }
    const merged = overlay(old, next);
    merged.id = old.id;
    merged.name = next.name;
    // "none" and "trait" are what the reader gives when the sheet does not
    // say; then the staff's choice stays, unless it stopped costing an action.
    const becameFree =
      !!next.activations && !spends(next) && !!old.activations && spends(old);
    if (!becameFree) {
      if (next.actor === 'none') merged.actor = old.actor;
      if (next.section === 'trait') merged.section = old.section;
    }
    if (refs?.defaultedActor.includes(next.id)) {
      merged.actor = old.actor;
      merged.section = old.section;
    }
    // The sheet seldom says whose the ability is: then the choice stays.
    if (next.formIds) merged.formIds = next.formIds;
    if (next.values) {
      merged.values = [
        ...next.values,
        ...(old.values ?? []).filter(
          (v) => !next.values!.some((n) => fold(n.label) === fold(v.label))
        ),
      ];
    }
    return merged;
  });
  const used = new Set(pairs.values());
  for (const next of incoming) {
    if (!used.has(next)) {
      powers.push({ ...next, id: freeId(next.id, powerIds) });
    }
  }

  // Progression, by level.
  const levels = new Map<number, ISummonLevel>(
    current.levels.map((l) => [l.level, l])
  );
  for (const old of current.levels) {
    if (!doc.levels.some((l) => l.level === old.level)) {
      kept(
        'Nível que não está no documento foi mantido.',
        `Nível ${old.level}`
      );
    }
  }
  const secrets = secretNames(forms);
  for (const next of doc.levels) {
    const old = levels.get(next.level);
    if (!old) {
      levels.set(next.level, next);
      continue;
    }
    const perks = [
      ...old.acquiredPerks,
      ...next.acquiredPerks.filter(
        (p) =>
          !old.acquiredPerks.some(
            (o) => fold(o.name ?? '') === fold(p.name ?? '')
          )
      ),
    ];
    const merged: ISummonLevel = {
      ...overlay(old, next),
      acquiredPerks: perks,
    };
    // "A definir" must not hide what was already written for the level.
    if (next.pending && !old.pending && old.acquiredPerks.length) {
      delete merged.pending;
    } else if (!next.pending) delete merged.pending;
    // A mark hidden for naming a hidden form is not rewritten into the open.
    if (!unnamed([old], secrets).length && unnamed([merged], secrets).length) {
      kept(
        'Este nível cita uma forma oculta e a ficha o tornaria visível: ficou como estava.',
        `Nível ${old.level}`
      );
      continue;
    }
    levels.set(next.level, merged);
  }

  const { origin, summoning } = doc;
  // What is merged above, plus what the sheet never changes.
  const own = [
    'forms',
    'powers',
    'levels',
    'origin',
    'summoning',
    'slug',
    'status',
    'icon',
    'categories',
    'diet',
    'drops',
    'products',
  ];
  const texts = Object.fromEntries(
    Object.entries(doc).filter(([key]) => !own.includes(key))
  ) as Partial<ISummon>;
  const mergedSummoning = overlay<ISummoning>(current.summoning, summoning);
  const mergedOrigin = mergeOrigin(current.origin, origin);

  const uses: TUse[] = [...new Set([...usesOf(current), ...usesOf(doc)])];
  const diet = mergeDiet(current.diet, doc.diet, kept);
  const drops = mergeYields(current.drops, doc.drops, idOf, concealed, kept);
  const products = mergeYields(
    current.products,
    doc.products,
    idOf,
    concealed,
    kept
  );
  const icon = current.icon ?? doc.icon;

  return {
    summon: {
      ...overlay<ISummon>(current, texts as ISummon),
      ...(uses.length > usesOf(current).length ? { categories: uses } : {}),
      ...(icon ? { icon } : {}),
      ...(diet ? { diet } : {}),
      ...(drops ? { drops } : {}),
      ...(products ? { products } : {}),
      ...(mergedOrigin ? { origin: mergedOrigin } : {}),
      ...(Object.keys(mergedSummoning).length
        ? { summoning: mergedSummoning }
        : {}),
      forms,
      powers,
      levels: [...levels.values()].sort((a, b) => a.level - b.level),
    },
    warnings: report.list(),
  };
}
