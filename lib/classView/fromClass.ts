import type ICharacterClass from '../../db/classes/class.d';
import type { IFeatureTable } from '../../db/classes/class.d';
import {
  archetypePickOf,
  classRoleLabel,
  classSlug,
  featureKey,
} from '../../db/l10n/classes';
import { talentSlotsOf } from '../../services/talentSlots';
import { archetypeFeatureLevel } from '../archetypeFeatureLevel';
import { shortText } from '../gameText/plain';
import { talentRequirementText } from '../talentRequirement';
import type {
  IClassAvailability,
  IClassView,
  IClassViewChoice,
  IClassViewFact,
  IClassViewLevel,
  IClassViewPower,
} from './types';
import { DEFAULT_UNAVAILABLE_REASON } from './visibility';

/** A `classes` document as it comes out of a lean read. */
export type IClassViewSource = Partial<ICharacterClass> &
  IClassAvailability & { name: string; slug: string };

const PROFICIENCY_LABELS = [
  ['armor', 'Armaduras'],
  ['weapons', 'Armas'],
  ['tools', 'Ferramentas'],
  ['savingThrows', 'Testes de resistência'],
  ['skills', 'Perícias'],
] as const;

const tablesOf = (tables?: IFeatureTable[]) =>
  (tables ?? []).map((t) => ({ head: t.headers ?? [], rows: t.rows ?? [] }));

/** Slugs of names, suffixed when the same list repeats one. */
function ids() {
  const seen = new Map<string, number>();
  return (name: string) => {
    const id = classSlug(name);
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return n > 1 ? `${id}-${n}` : id;
  };
}

interface IEntry {
  name: string;
  level?: number | null;
  description?: string;
  tables?: IFeatureTable[];
}

function power(
  entry: IEntry,
  id: string,
  kind: IClassViewPower['kind'],
  origin: IClassViewPower['origin'],
  extra: Partial<IClassViewPower> = {}
): IClassViewPower {
  return {
    id,
    name: shortText(entry.name),
    kind,
    origin,
    ...(entry.level ? { level: entry.level } : {}),
    tags: [],
    requirements: [],
    description: entry.description ?? '',
    tables: tablesOf(entry.tables),
    improves: [],
    ...extra,
  };
}

/** An edition 1 document as a view. It has nothing staff only. */
export function viewFromClass(klass: IClassViewSource): IClassView {
  const selectable = klass.selectable !== false;
  const reason = selectable
    ? undefined
    : klass.unavailableReason || DEFAULT_UNAVAILABLE_REASON;

  const rows = [...(klass.levels ?? [])].sort((a, b) => a.level - b.level);
  const slots = talentSlotsOf(klass);

  const featureId = ids();
  const byKey = new Map<string, string>();
  const choices: IClassViewChoice[] = [];
  const abilities = (klass.features ?? []).map((f) => {
    const id = featureId(f.name);
    if (!byKey.has(featureKey(f.name))) byKey.set(featureKey(f.name), id);
    if (f.choice) {
      const optionId = ids();
      choices.push({
        id: `${id}-escolha`,
        name: f.choice.label,
        powerId: id,
        options: (f.choice.options ?? []).map((name) => ({
          id: optionId(name),
          name,
        })),
        ...(f.choice.freeText ? { freeText: true } : {}),
      });
    }
    return power(f, id, 'ability', 'base');
  });

  const count = (list: number[] | undefined, level: number) =>
    (list ?? []).filter((n) => n === level).length;

  const progression: IClassViewLevel[] = rows.map((row) => {
    const grants = row.grants?.length
      ? row.grants
      : (row.features ?? []).map((name) => ({ options: [{ name }] }));
    const branch = (slots.branch ?? []).some((b) => b.level === row.level);
    return {
      level: row.level,
      ...(row.proficiencyBonus !== undefined
        ? { proficiencyBonus: row.proficiencyBonus }
        : {}),
      gains: grants.map((grant) => ({
        options: grant.options.map((o) => {
          const powerId = byKey.get(featureKey(o.name));
          return {
            label: o.name,
            ...(powerId ? { powerId } : {}),
            ...('requiresPrerequisite' in o && o.requiresPrerequisite
              ? { requiresPrerequisite: true }
              : {}),
          };
        }),
      })),
      techniquePicks: 0,
      archetypeMilestone: grants.some((g) =>
        g.options.some((o) => archetypePickOf(o.name) !== null)
      ),
      abilityScorePoints: /atributo/i.test(row.abilityScoreIncrease ?? '')
        ? 2
        : 0,
      abilityScoreOrTalent: /talento/i.test(row.abilityScoreIncrease ?? ''),
      talents: {
        general: count(slots.general, row.level),
        classOnly: count(slots.classOnly, row.level),
        orArchetype: branch,
      },
      ...(row.cantripsKnown || row.spellSlots?.length || row.spellSlotsRaw
        ? {
            magic: {
              ...(row.cantripsKnown
                ? { cantripsKnown: row.cantripsKnown }
                : {}),
              ...(row.spellSlots?.length ? { spellSlots: row.spellSlots } : {}),
              ...(row.spellSlotsRaw ? { slotsRaw: row.spellSlotsRaw } : {}),
            },
          }
        : {}),
      columns: row.columns ?? {},
    };
  });

  const archetypes = (klass.archetypes ?? []).map((a) => {
    const id = ids();
    return {
      id: a.slug,
      name: shortText(a.name),
      roles: [],
      description: a.description ? [a.description] : [],
      profile: null,
      requires: [],
      eligibility: reason
        ? { status: 'closed' as const, reason }
        : { status: 'open' as const },
      abilities: (a.features ?? []).map((f) =>
        power(
          { ...f, level: archetypeFeatureLevel(f) },
          id(f.name),
          'ability',
          'archetype'
        )
      ),
      sharedRules: [],
      choices: [],
      techniques: [],
    };
  });

  const talentId = ids();
  const talents = (klass.talents ?? []).map((t) => {
    const requirement = talentRequirementText(t);
    return power(t, talentId(t.name), 'talent', 'talent', {
      requirements: requirement ? [shortText(requirement)] : [],
      ...(t.group ? { group: t.group } : {}),
      ...(t.unlock ? { groupNote: t.unlock } : {}),
      ...(t.stackable ? { repeatable: { distinctChoice: false } } : {}),
    });
  });

  const lists = (klass.catalogs ?? []).map((c) => {
    const itemId = ids();
    return {
      id: c.slug,
      name: c.name,
      ...(c.kind ? { kind: c.kind } : {}),
      ...(c.icon ? { icon: c.icon } : {}),
      ...(c.description ? { description: c.description } : {}),
      items: (c.items ?? []).map((item) =>
        power(item, itemId(item.name), 'item', 'list', {
          requirements: item.requirement ? [shortText(item.requirement)] : [],
          ...(item.spell ? { spell: item.spell } : {}),
        })
      ),
      ...(c.groupA ? { groupA: c.groupA } : {}),
      ...(c.groupB ? { groupB: c.groupB } : {}),
      ...(c.pickable !== undefined ? { pickable: c.pickable } : {}),
      ...(c.requiresArchetype
        ? { requiresArchetype: c.requiresArchetype }
        : {}),
    };
  });

  const proficiencies: IClassViewFact[] = PROFICIENCY_LABELS.flatMap(
    ([key, label]) => {
      const value = klass.proficiencies?.[key];
      return value ? [{ label, value: shortText(value) }] : [];
    }
  );
  if (!proficiencies.length && klass.proficiencies?.raw) {
    proficiencies.push({
      label: 'Proficiências',
      value: shortText(klass.proficiencies.raw),
    });
  }
  const archetypeLevel = progression.find((l) => l.archetypeMilestone)?.level;

  return {
    edition: 1,
    header: {
      slug: klass.slug,
      name: klass.name,
      ...(klass.image ? { image: { url: klass.image, alt: klass.name } } : {}),
      roles: (klass.roles ?? []).map(classRoleLabel),
      ...(klass.shortDescription
        ? { tagline: shortText(klass.shortDescription) }
        : {}),
      presentation: klass.description ? [klass.description] : [],
      ...(klass.hitDie ? { hitDie: klass.hitDie } : {}),
      ...(klass.hpAtFirstLevel
        ? { hpAtFirstLevel: shortText(klass.hpAtFirstLevel) }
        : {}),
      ...(klass.hpPerLevel ? { hpPerLevel: shortText(klass.hpPerLevel) } : {}),
      proficiencies,
      equipment: (klass.startingEquipment ?? []).map(shortText),
      facts: klass.startingGil
        ? [{ label: 'Gil inicial', value: shortText(klass.startingGil) }]
        : [],
      selectable,
      ...(reason ? { unavailableReason: reason } : {}),
      isUnique: klass.isUnique === true,
    },
    ...(archetypeLevel ? { archetypeLevel } : {}),
    progression,
    stances: [],
    sharedRules: [],
    archetypes,
    abilities,
    rules: [],
    techniques: [],
    talents,
    choices,
    lists,
    orders: klass.divineOrders ?? [],
    domains: klass.domains ?? [],
    ...(klass.spellcastingAbility
      ? { spellcastingAbility: klass.spellcastingAbility }
      : {}),
  };
}
