/**
 * Pure rules of the point-based hybrid heritage: what the strong blood grants,
 * what can be bought, the budget, the validation levels and the dependencies.
 * Shared by client and server; races and matrix rows come in as arguments.
 *
 * Nothing here names a race or a trait: the classification is confidential and
 * lives in the matrix rows.
 */

import type {
  IHybridRow,
  THybridFlag,
  THybridRequirement,
} from '../../db/hybridMatrix/hybridRow.d';
import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '../../db/citizens/citizen.d';
import type { IRaceTrait } from '../../db/races/race.d';
import { sameContent } from '../../services/raceTraits.service';
import {
  effectiveSubrace,
  isMixed,
  parseCreationGrants,
  type IGrantEntry,
  type IRaceRulesInput,
} from '../raceRules';
import { isCreationChoiceTrait, isRacialAptitudeTrait } from '../raceView';
import { indexMatrix, matrixKey, evolutionKey } from './matrix';

/** Profile texts the numbers and the lineage are read from. */
export interface IHybridProfile {
  abilityScoreIncrease?: string;
  abilityBonusOverride?: string;
  languages?: string;
  languagesOverride?: string;
  speed?: string;
  size?: string;
  maturity?: string;
  longevity?: string;
  creationGrants?: string;
}

export interface IHybridRace extends IHybridProfile {
  slug: string;
  name: string;
  /** Icon of the race family, shown in the crest diamonds. */
  crest?: string;
  managed?: boolean;
  choiceRules?: { kind: string; points?: number }[];
  traits?: IRaceTrait[];
  baseOnlyTraits?: IRaceTrait[];
  lineages?: {
    slug: string;
    name?: string;
    element?: string;
    color?: string;
  }[];
  subraces: (IHybridProfile & {
    slug: string;
    name: string;
    traits?: IRaceTrait[];
    availability?: { sex?: 'M' | 'F'; note?: string };
  })[];
  evolutions?: { slug: string; name?: string; traits?: IRaceTrait[] }[];
}

/** Budget of the mixed race, or `null` while the new rules are dormant. */
export function hybridPointsOf(
  race: Pick<IHybridRace, 'managed' | 'choiceRules'> | undefined
): number | null {
  if (!race?.managed) return null;
  const rule = race.choiceRules?.find((r) => r.kind === 'hybridHeritage');
  return rule?.points ?? null;
}

export type THybridLevel = 'block' | 'warning' | 'review' | 'incomplete';

export type THybridStep =
  'origens' | 'subraca' | 'linhagem' | 'sangue' | 'heranca' | 'opcoes';

export interface IHybridIssue {
  level: THybridLevel;
  step: THybridStep;
  message: string;
}

export const REVIEW_PREFIX = 'Revisão do narrador:';

export interface IHybridOrigin {
  race: IHybridRace;
  subrace?: string;
  lineage?: string;
  dominant: boolean;
}

export type THybridVia = 'strongBlood' | 'heritage' | 'staff';

export interface IHybridTrait {
  ref: ICitizenRaceTraitRef;
  trait: IRaceTrait;
  /** Absent for a trait with no classification. */
  row?: IHybridRow;
  via: THybridVia;
  /** Name of the option chosen in the trait. */
  option?: string;
  /** False when a requirement is missing: no skill, expertise or number. */
  effective: boolean;
  missing: THybridRequirement[];
  /**
   * Its speed depends on an anatomy the dominant origin does not give: it stays
   * out of the sheet until the staff grants the same trait.
   */
  pendingAnatomy: boolean;
}

/** One trait the screen lists for buying, available or not. */
export interface IHybridOffer {
  ref: ICitizenRaceTraitRef;
  trait: IRaceTrait;
  row?: IHybridRow;
  dominant: boolean;
  /** Points; `null` when it cannot be bought at all. */
  cost: number | null;
  /** Why it cannot be bought, in pt-BR. Absent when it can. */
  blocked?: string;
  bought: boolean;
}

export interface IHybridResult {
  origins: IHybridOrigin[];
  /** Everything the character has, by any way, without repetition. */
  traits: IHybridTrait[];
  offers: IHybridOffer[];
  points: number;
  spent: number;
  issues: IHybridIssue[];
}

export interface IHybridInput {
  choice: ICitizenRaceChoice | undefined;
  /** The pure races, by slug: origins and any race the staff granted from. */
  races: Map<string, IHybridRace>;
  rows: IHybridRow[];
  points: number;
}

const COST: Partial<Record<IHybridRow['cls'], number>> = { C: 1, S: 2 };

const DARK_VISION =
  /vis[aã]o n[oa] escur|enxergar (?:na escurid[aã]o|no escuro)/i;
/** A sentence about what the trait does NOT give is not dark vision. */
const DENIED = /\bn[aã]o (?:concede|permite)\b[^.]*/gi;
const ARMOR_FORMULA = /\b(?:CA|Classe de Armadura)\b[^.]{0,30}?\b1\d\s*\+/i;
const WINGS = /\basas\b/i;

interface ISource {
  ref: ICitizenRaceTraitRef;
  trait: IRaceTrait;
}

/** The traits of one place of a race, addressed as the matrix does. */
const sourcesOf = (
  race: Pick<IHybridRace, 'slug'>,
  traits: IRaceTrait[] | undefined,
  subrace?: string
): ISource[] =>
  (traits ?? [])
    .filter((trait) => !isRacialAptitudeTrait(trait))
    .map((trait) => ({
      ref: {
        race: race.slug,
        ...(subrace ? { subrace } : {}),
        name: trait.name,
      },
      trait,
    }));

const sharedOf = (
  race: Pick<IHybridRace, 'slug' | 'traits' | 'baseOnlyTraits'>
) => sourcesOf(race, [...(race.traits ?? []), ...(race.baseOnlyTraits ?? [])]);

const subraceTraitsOf = (race: IHybridRace, slug: string | undefined) => {
  const sub = race.subraces.find((s) => s.slug === slug);
  return sub ? sourcesOf(race, sub.traits, sub.slug) : [];
};

/** Every trait of a race, evolutions included, with its reference. */
export const raceSources = (
  race: Omit<IHybridRace, 'managed' | 'choiceRules'>
) => [
  ...sharedOf(race),
  ...race.subraces.flatMap((s) => sourcesOf(race, s.traits, s.slug)),
  ...(race.evolutions ?? []).flatMap((e) =>
    sourcesOf(race, e.traits, evolutionKey(e.slug ?? ''))
  ),
];

/** Any trait of a race, evolutions included: what a staff grant may point to. */
export function findTrait(
  races: Map<string, Omit<IHybridRace, 'managed' | 'choiceRules'>>,
  ref: ICitizenRaceTraitRef
): IRaceTrait | undefined {
  const race = races.get(ref.race);
  if (!race) return undefined;
  const key = matrixKey(ref);
  return raceSources(race).find((s) => matrixKey(s.ref) === key)?.trait;
}

/** A shared trait that only some sub-races have. */
const allowedIn = (row: IHybridRow | undefined, subrace: string | undefined) =>
  !row?.onlySubraces ||
  (subrace !== undefined && row.onlySubraces.includes(subrace));

/**
 * Whether the strong blood gives this trait of the dominant origin. A shared
 * trait with no classification is given and marked for review.
 */
function givenByBlood(
  row: IHybridRow | undefined,
  shared: boolean,
  subrace: string | undefined
): boolean {
  if (!row) return shared;
  if (!allowedIn(row, subrace)) return false;
  switch (row.strong) {
    case 'yes':
    case 'conditional':
      return shared;
    // Limitations follow the dominant race or sub-race; anatomy is a record.
    case 'limitation':
    case 'structural':
      return true;
    default:
      return false;
  }
}

const usableText = (held: Pick<IHybridTrait, 'trait' | 'option'>) => {
  const option = held.trait.options?.find((o) => o.name === held.option);
  return [
    held.trait.name,
    held.trait.description,
    option?.name,
    option?.description,
  ]
    .filter(Boolean)
    .join(' ');
};

/** Flight speed of a held trait, counting the chosen option. */
const fliesBy = (held: IHybridTrait) =>
  !!(held.row?.speed?.fly ?? held.row?.optionSpeed?.[held.option ?? '']?.fly);

const needLabel = (need: THybridRequirement) =>
  need === 'voo'
    ? 'algum deslocamento de voo'
    : need === 'asas'
      ? 'asas funcionais'
      : `"${need.name}"`;

/**
 * Wings are anatomy, so they come from the dominant origin (its traits mention
 * them, bought or not) or from what the staff granted.
 */
function hasWings(
  origins: IHybridOrigin[],
  rowOf: TRowOf,
  held: IHybridTrait[]
) {
  const dominant = origins.find((o) => o.dominant);
  const biological = dominant
    ? [
        ...sharedOf(dominant.race).filter((s) =>
          allowedIn(rowOf(s.ref), dominant.subrace)
        ),
        ...subraceTraitsOf(dominant.race, dominant.subrace),
      ].some((s) => WINGS.test(`${s.trait.name} ${s.trait.description}`))
    : false;
  return (
    biological ||
    held.some(
      (h) =>
        !h.pendingAnatomy &&
        // A chosen flight option of the dominant origin, or a staff grant.
        ((h.ref.race === dominant?.race.slug && !h.row?.speed && fliesBy(h)) ||
          (h.via === 'staff' && (fliesBy(h) || WINGS.test(usableText(h)))))
    )
  );
}

type TRowOf = (ref: ICitizenRaceTraitRef) => IHybridRow | undefined;

/**
 * Turns off what lacks its requirement, until nothing else changes: a base
 * that is itself inert satisfies nobody.
 */
function applyDependencies(held: IHybridTrait[], wings: boolean) {
  let changed = true;
  while (changed) {
    changed = false;
    const active = held.filter((h) => h.effective);
    const keys = new Set(active.map((h) => matrixKey(h.ref)));
    const flight = active.some((h) => !h.pendingAnatomy && fliesBy(h));
    for (const item of active) {
      // Staff grants keep their effect whatever the requirement.
      if (item.via === 'staff') continue;
      item.missing = (item.row?.requires ?? []).filter((need) =>
        need === 'voo'
          ? !flight
          : need === 'asas'
            ? !wings
            : !keys.has(matrixKey(need))
      );
      if (item.missing.length > 0) {
        item.effective = false;
        changed = true;
      }
    }
  }
}

/** Warnings about what the character has: redundancy and pending magic. */
function traitWarnings(held: IHybridTrait[]): IHybridIssue[] {
  const issues: IHybridIssue[] = [];
  const warn = (message: string) =>
    issues.push({ level: 'warning', step: 'heranca', message });
  const names = (list: IHybridTrait[]) =>
    list.map((h) => `"${h.ref.name}"`).join(' e ');
  const active = held.filter((h) => h.effective);

  for (const item of held) {
    if (item.missing.length > 0) {
      warn(
        `"${item.ref.name}" não tem efeito: requer ${item.missing.map(needLabel).join(' e ')}.`
      );
    }
  }

  const skills = new Map<
    string,
    { from: IHybridTrait; grant: IGrantEntry }[]
  >();
  for (const from of active) {
    for (const grant of parseCreationGrants(from.row?.grants)) {
      if (grant.kind !== 'fixedSkill' || !grant.skill) continue;
      skills.set(grant.skill, [
        ...(skills.get(grant.skill) ?? []),
        { from, grant },
      ]);
    }
  }
  for (const [skill, list] of skills) {
    // An express expertise rule makes the repetition useful.
    if (list.length < 2 || list.some((x) => x.grant.expertise)) continue;
    warn(
      `${names(list.map((x) => x.from))} dão a mesma proficiência (${skill}): conta uma vez só.`
    );
  }

  const armor = active.filter((h) => ARMOR_FORMULA.test(usableText(h)));
  if (armor.length > 1) {
    warn(`${names(armor)} são fórmulas de CA alternativas e não se somam.`);
  }
  const darkness = active.filter((h) =>
    DARK_VISION.test(usableText(h).replace(DENIED, ''))
  );
  if (darkness.length > 1) {
    warn(`${names(darkness)} repetem a visão no escuro.`);
  }

  for (const item of active) {
    if (item.row?.flags?.includes('pendingMagic')) {
      warn(`"${item.ref.name}" depende de uma regra de magia ainda pendente.`);
    }
  }
  return issues;
}

/** Combinations the narrator has to look at when approving the sheet. */
function reviewIssues(
  held: IHybridTrait[],
  origins: IHybridOrigin[],
  rowOf: TRowOf,
  wings: boolean
): IHybridIssue[] {
  const issues: IHybridIssue[] = [];
  const review = (message: string) =>
    issues.push({
      level: 'review',
      step: 'heranca',
      message: `${REVIEW_PREFIX} ${message}`,
    });
  const flagged = (flag: THybridFlag) =>
    held.filter((h) => h.effective && h.row?.flags?.includes(flag));
  const names = (list: IHybridTrait[]) =>
    list.map((h) => `"${h.ref.name}"`).join(' e ');

  // Staff grants are final: only what the player put together is reviewed.
  const stacked = (flag: THybridFlag, what: string) => {
    const list = flagged(flag);
    if (list.length > 1 && list.some((h) => h.via === 'heritage')) {
      review(`${names(list)} somam ${what}.`);
    }
  };
  stacked('hpPerLevel', 'PV por nível');
  stacked('extraDamage', 'dano extra');

  const secondary = origins.find((o) => !o.dominant);
  const hasDominant = origins.some((o) => o.dominant);
  if (!secondary || !hasDominant) return issues;

  const tied = subraceTraitsOf(secondary.race, secondary.subrace).find(
    (s) => rowOf(s.ref)?.strong === 'limitation'
  );
  for (const item of held) {
    if (item.via !== 'heritage' || item.ref.race !== secondary.race.slug) {
      continue;
    }
    const suppliedWings = item.row?.requires?.includes('asas') && wings;
    if (item.row?.flags?.includes('anatomy') && !suppliedWings) {
      review(
        `"${item.ref.name}" exige uma anatomia que a raça dominante não fornece.`
      );
    }
    if (tied && item.ref.subrace === secondary.subrace) {
      review(
        `"${item.ref.name}" vem de uma sub-raça secundária que tem a limitação "${tied.ref.name}".`
      );
    }
  }
  return issues;
}

/**
 * The whole evaluation of a mixed choice. It never throws: an incomplete or
 * invalid choice yields what can already be granted, plus the issues.
 */
export function evaluateHybrid(input: IHybridInput): IHybridResult {
  const { choice, races, rows, points } = input;
  const rowOf = indexMatrix(rows);
  const classified = new Set(rows.map((row) => row.race));
  const issues: IHybridIssue[] = [];
  const add = (level: THybridLevel, step: THybridStep, message: string) =>
    issues.push({ level, step, message });

  // ── Origins ──
  const slugs = choice?.parents ?? [];
  if (slugs.length > 2) add('block', 'origens', 'São no máximo duas origens.');
  if (new Set(slugs).size !== slugs.length) {
    add('block', 'origens', 'As duas origens precisam ser raças diferentes.');
  }
  const unique = [...new Set(slugs)];
  if (unique.length < 2) {
    add('incomplete', 'origens', 'Escolha as duas raças de origem.');
  }
  const dominantSlug = choice?.dominantParent;
  if (!dominantSlug) {
    add('incomplete', 'sangue', 'Escolha a raça dominante (Sangue Forte).');
  } else if (!unique.includes(dominantSlug)) {
    add('block', 'sangue', 'A raça dominante precisa ser uma das origens.');
  }

  const origins: IHybridOrigin[] = [];
  for (const slug of unique.slice(0, 2)) {
    const race = races.get(slug);
    if (!race || isMixed(race) || !classified.has(slug)) {
      add('block', 'origens', `"${race?.name ?? slug}" não pode ser origem.`);
      continue;
    }
    const picked = choice?.parentChoices?.[slug];
    if (
      picked?.subrace &&
      !race.subraces.some((s) => s.slug === picked.subrace)
    ) {
      add(
        'block',
        'subraca',
        `"${picked.subrace}" não é sub-raça de ${race.name}.`
      );
    }
    const subrace = effectiveSubrace(race as IRaceRulesInput, picked?.subrace);
    if (!subrace && !picked?.subrace && race.subraces.length > 0) {
      add('incomplete', 'subraca', `Escolha a sub-raça de ${race.name}.`);
    }
    const lineage = picked?.lineage;
    if (race.lineages?.length) {
      if (!lineage) {
        add('incomplete', 'linhagem', `Escolha a linhagem de ${race.name}.`);
      } else if (!race.lineages.some((l) => l.slug === lineage)) {
        add(
          'block',
          'linhagem',
          `"${lineage}" não é linhagem de ${race.name}.`
        );
      }
    }
    origins.push({
      race,
      ...(subrace ? { subrace } : {}),
      ...(lineage ? { lineage } : {}),
      dominant: slug === dominantSlug,
    });
  }

  const optionOf = (ref: ICitizenRaceTraitRef, trait: IRaceTrait) => {
    const key = matrixKey(ref);
    const picked = choice?.traitOptions?.find((p) => matrixKey(p.ref) === key);
    return trait.options?.find((o) => o.name === picked?.option)?.name;
  };
  const held = new Map<string, IHybridTrait>();
  const hold = ({ ref, trait }: ISource, via: THybridVia) => {
    const row = rowOf(ref);
    const option = optionOf(ref, trait);
    held.set(matrixKey(ref), {
      ref,
      trait,
      ...(row ? { row } : {}),
      via,
      ...(option ? { option } : {}),
      effective: true,
      missing: [],
      pendingAnatomy: false,
    });
  };

  // ── Strong blood ──
  const dominant = origins.find((o) => o.dominant);
  if (dominant) {
    const give = (list: ISource[], shared: boolean) => {
      for (const source of list) {
        const row = rowOf(source.ref);
        if (!givenByBlood(row, shared, dominant.subrace)) continue;
        hold(source, 'strongBlood');
        if (!row) {
          add(
            'review',
            'sangue',
            `${REVIEW_PREFIX} "${source.ref.name}" ainda não tem classificação.`
          );
        }
      }
    };
    give(sharedOf(dominant.race), true);
    give(subraceTraitsOf(dominant.race, dominant.subrace), false);
  }
  const inherited = [...held.values()];
  const alreadyGiven = (source: ISource) =>
    held.get(matrixKey(source.ref))?.via === 'strongBlood' ||
    inherited.some((h) => sameContent(h.trait, source.trait));

  // ── What can be bought ──
  const offers: IHybridOffer[] = origins.flatMap((origin) => {
    const pool = [
      // The dominant shared package is granted, never bought.
      ...(origin.dominant ? [] : sharedOf(origin.race)),
      ...subraceTraitsOf(origin.race, origin.subrace),
    ];
    return pool.map(({ ref, trait }) => {
      const row = rowOf(ref);
      const cost = row ? (COST[row.cls] ?? null) : null;
      let blocked: string | undefined;
      if (alreadyGiven({ ref, trait })) blocked = 'Já vem pelo Sangue Forte.';
      else if (!row) blocked = 'Ainda sem classificação.';
      else if (cost === null) blocked = 'Restrita: não pode ser comprada.';
      else if (!allowedIn(row, origin.subrace)) {
        blocked = 'Vedada a esta sub-raça.';
      }
      return {
        ref,
        trait,
        ...(row ? { row } : {}),
        dominant: origin.dominant,
        cost: blocked ? null : cost,
        ...(blocked ? { blocked } : {}),
        bought: false,
      };
    });
  });

  // ── Purchases ──
  let spent = 0;
  const seen: ISource[] = [];
  for (const ref of choice?.hybridTraits ?? []) {
    const key = matrixKey(ref);
    const offer = offers.find((o) => matrixKey(o.ref) === key);
    if (!offer) {
      add(
        'block',
        'heranca',
        held.has(key)
          ? `"${ref.name}" já vem pelo Sangue Forte.`
          : `"${ref.name}" não está disponível para estas origens.`
      );
      continue;
    }
    if (seen.some((s) => sameContent(s.trait, offer.trait))) {
      add('block', 'heranca', `"${ref.name}" foi escolhida duas vezes.`);
      continue;
    }
    seen.push(offer);
    offer.bought = true;
    if (offer.blocked || offer.cost === null) {
      add('block', 'heranca', `"${ref.name}": ${offer.blocked}`);
      continue;
    }
    spent += offer.cost;
    hold(offer, 'heritage');
  }
  if (spent > points) {
    add(
      'block',
      'heranca',
      `A Herança Híbrida passa do limite: ${spent} de ${points} pontos.`
    );
  } else if (spent < points) {
    const left = points - spent;
    add(
      'warning',
      'heranca',
      `${left === 1 ? 'Sobra' : 'Sobram'} ${left} ${left === 1 ? 'ponto' : 'pontos'} de Herança Híbrida.`
    );
  }

  // ── Staff grants: no rule applies, and they win over a purchase ──
  for (const ref of choice?.staffTraits ?? []) {
    const trait = findTrait(races, ref);
    if (!trait) {
      add('warning', 'heranca', `"${ref.name}" não existe mais no cadastro.`);
      continue;
    }
    hold({ ref, trait }, 'staff');
  }

  // ── Anatomy and dependencies ──
  const traits = [...held.values()];
  for (const item of traits) {
    item.pendingAnatomy =
      item.via === 'heritage' &&
      item.ref.race !== dominant?.race.slug &&
      !!item.row?.flags?.includes('anatomy') &&
      !!(item.row.speed || item.row.optionSpeed);
  }
  const wings = hasWings(origins, rowOf, traits);
  applyDependencies(traits, wings);
  for (const item of traits) {
    if (isCreationChoiceTrait(item.trait) && !item.option) {
      add('incomplete', 'opcoes', `Escolha uma opção de "${item.ref.name}".`);
    }
  }
  issues.push(
    ...traitWarnings(traits),
    ...reviewIssues(traits, origins, rowOf, wings)
  );

  return { origins, traits, offers, points, spent, issues };
}

/**
 * Sorts the purchases the staff is adding: `outside` break a rule or the budget
 * and belong to the staff grants; `redundant` are already held. The others
 * stay as purchases. `input.choice.hybridTraits` holds everything bought.
 */
export function splitStaffPurchases(
  input: IHybridInput,
  added: ICitizenRaceTraitRef[]
): { outside: ICitizenRaceTraitRef[]; redundant: ICitizenRaceTraitRef[] } {
  const addedKeys = new Set(added.map(matrixKey));
  const base = evaluateHybrid({
    ...input,
    choice: {
      ...input.choice,
      hybridTraits: (input.choice?.hybridTraits ?? []).filter(
        (ref) => !addedKeys.has(matrixKey(ref))
      ),
      staffTraits: [],
    },
  });
  const outside: ICitizenRaceTraitRef[] = [];
  const redundant: ICitizenRaceTraitRef[] = [];
  const bought = base.offers.filter((o) => o.bought).map((o) => o.trait);
  let spent = base.spent;
  for (const ref of added) {
    const key = matrixKey(ref);
    const offer = base.offers.find((o) => matrixKey(o.ref) === key);
    const blood = base.traits.some(
      (t) => t.via === 'strongBlood' && matrixKey(t.ref) === key
    );
    if (blood || (offer && bought.some((t) => sameContent(t, offer.trait)))) {
      redundant.push(ref);
    } else if (!offer || offer.cost === null) {
      outside.push(ref);
    } else if (spent + offer.cost > input.points) {
      outside.push(ref);
    } else {
      spent += offer.cost;
      bought.push(offer.trait);
    }
  }
  return { outside, redundant };
}
