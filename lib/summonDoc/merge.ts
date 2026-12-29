/**
 * A sheet over a registered species. The sheet wins for what it says; address,
 * status, images, ids and everything it does not bring stay. Nothing is
 * removed: what the sheet lacks is kept and reported. Pure.
 */
import type {
  ISummon,
  ISummonForm,
  ISummonLevel,
  ISummonOrigin,
  ISummonPower,
  ISummonSheet,
  ISummoning,
} from '../../db/summons/summon';
import { fold, slugify } from '../raceDoc/text';
import type { ISummonDocResult } from './types';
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

export function mergeSummonDoc(
  doc: ISummon,
  current: ISummon
): ISummonDocResult {
  const report = createReport();
  const kept = (message: string, name: string) =>
    report.add(WHERE, message, name);

  // Forms, by name. Links of players point to their ids.
  const formIds = new Set(current.forms.map((f) => f.id));
  const idOf = new Map<string, string>();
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
    const summoning = overlay<Partial<ISummoning>>(
      old.summoning,
      next.summoning
    );
    return {
      ...overlay(old, {
        ...next,
        id: old.id,
        name: old.name,
        image: old.image ?? next.image,
        sheet: overlay<Partial<ISummonSheet>>(old.sheet, next.sheet),
      }),
      ...(Object.keys(summoning).length ? { summoning } : {}),
    };
  });
  for (const next of doc.forms) {
    if (idOf.has(next.id)) continue;
    const id = freeId(next.id, formIds);
    idOf.set(next.id, id);
    forms.push({ ...next, id });
    kept(
      'Forma do documento sem outra de mesmo nome no cadastro: entrou como forma nova. Se for a mesma com outro nome, ajuste antes de salvar.',
      next.name || 'sem nome'
    );
  }

  // Abilities, by name.
  const powerIds = new Set(current.powers.map((p) => p.id));
  const used = new Set<ISummonPower>();
  const powers: ISummonPower[] = current.powers.map((old) => {
    const next = byName(doc.powers, old.name);
    if (!next || used.has(next)) {
      kept(
        'Habilidade que não está no documento foi mantida como estava.',
        old.name
      );
      return old;
    }
    used.add(next);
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
    // The sheet seldom says whose the ability is: then the choice stays.
    if (next.formIds) {
      merged.formIds = next.formIds.map((id) => idOf.get(id) ?? id);
    }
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
  for (const next of doc.powers) {
    if (used.has(next)) continue;
    powers.push({
      ...next,
      id: freeId(next.id, powerIds),
      ...(next.formIds
        ? { formIds: next.formIds.map((id) => idOf.get(id) ?? id) }
        : {}),
    });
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
  ];
  const texts = Object.fromEntries(
    Object.entries(doc).filter(([key]) => !own.includes(key))
  ) as Partial<ISummon>;
  const mergedSummoning = overlay<ISummoning>(current.summoning, summoning);
  const mergedOrigin = mergeOrigin(current.origin, origin);

  return {
    summon: {
      ...overlay<ISummon>(current, texts as ISummon),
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
