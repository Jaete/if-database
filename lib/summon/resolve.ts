/**
 * A species as one form of it reads: inheritance between forms, then every
 * formula resolved, with or without a summoner. Pure; nothing here is stored.
 */
import type {
  ISummon,
  ISummonForm,
  ISummoning,
  ISummonPower,
  ISummonSheet,
  ISummonUsage,
  ISummonValue,
  IMeasure,
  IYield,
  IAttachedMonster,
  IUseOverride,
  TSpeedMode,
  TUse,
} from '../../db/summons/summon';
import type { IDefenses, ISenses } from '../../db/creatures/creatures';
import { limitPeriod } from '../classDoc/limits';
import type { IPowerUsage } from '../classView/usage';
import type { IClassViewLimit } from '../classView/types';
import { modifierOf, type AttributeKey } from '../stats';
import {
  resolveFormula,
  type IFormulaContext,
  type IInvokerContext,
  type TFormulaResult,
} from './formula';
import { lineageOf } from './tree';

// ── Inheritance ────────────────────────────────────────────────────────────

export interface IEffectiveForm {
  id: string;
  name: string;
  level?: number;
  image?: string;
  /** Never inherited from another form. */
  description?: string;
  sheet: Partial<ISummonSheet>;
  summoning?: ISummoning;
  powers: ISummonPower[];
  /** Absent when there are none. */
  drops?: IYield[];
  products?: IYield[];
}

/** What a form reads from; `monsters` comes attached to the served species. */
export type ISummonSource = Pick<
  ISummon,
  'forms' | 'summoning' | 'powers' | 'drops' | 'products' | 'overrides'
> & { monsters?: Record<string, IAttachedMonster> };

/** An absent field never erases what came before. */
const present = <T extends object>(value: T | undefined): Partial<T> =>
  Object.fromEntries(
    Object.entries(value ?? {}).filter(([, v]) => v !== undefined && v !== null)
  ) as Partial<T>;

/** Groups whose entries are fields of their own. */
const LEAF_GROUPS = ['stats', 'speed', 'defenses', 'senses'];

/** Field by field. Empty defenses or senses are a choice, and replace. */
function overlaid(
  base: Partial<ISummonSheet>,
  top: Partial<ISummonSheet> | undefined
): Partial<ISummonSheet> {
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(present(top))) {
    out[key] =
      LEAF_GROUPS.includes(key) && Object.keys(value as object).length
        ? { ...(out[key] as object), ...present(value as object) }
        : value;
  }
  return out as Partial<ISummonSheet>;
}

const listedIn = <T extends { formIds?: string[] }>(
  records: T[] | undefined,
  formId: string
) =>
  (records ?? []).filter(
    (r) => !r.formIds?.length || r.formIds.includes(formId)
  );

/**
 * Without `formId`, the initial form. Null when the form does not exist. Field
 * by field: the override of `use` > the form's own > the Bestiary > the form it
 * comes from. Without Bestiary or override, a group is inherited as a whole.
 */
export function effectiveForm(
  summon: ISummonSource,
  formId?: string,
  use?: TUse
): IEffectiveForm | null {
  const index = formId ? summon.forms.findIndex((f) => f.id === formId) : 0;
  const form: ISummonForm | undefined = summon.forms[index];
  if (!form) return null;

  const chain = lineageOf(summon.forms, index);
  const overrides = use ? summon.overrides?.[use]?.forms : undefined;
  const monsterOf = (f: ISummonForm) =>
    f.monster?.useSheet ? summon.monsters?.[f.id] : undefined;

  let sheet: Partial<ISummonSheet> = {};
  let image: string | undefined;
  let byField = false;
  for (const f of chain) {
    const override = overrides?.[f.id];
    const monster = monsterOf(f);
    byField ||= !!f.monster?.useSheet || !!override?.sheet;
    if (monster) sheet = overlaid(sheet, monster.sheet);
    sheet = byField
      ? overlaid(sheet, f.sheet)
      : { ...sheet, ...present(f.sheet) };
    sheet = overlaid(sheet, override?.sheet);
    image = override?.image || f.image || monster?.image || image;
  }
  const summoning = chain.reduce<Partial<ISummoning>>((all, f) => {
    const own = present(f.summoning);
    // Three separate texts: rewriting one keeps the others.
    const resummon = { ...all.resummon, ...present(own.resummon) };
    return {
      ...all,
      ...own,
      ...(Object.keys(resummon).length ? { resummon } : {}),
    };
  }, present(summon.summoning));

  const monster = monsterOf(form);
  const description =
    overrides?.[form.id]?.description ||
    form.description ||
    monster?.description;
  const ownDrops = listedIn(summon.drops, form.id);
  const drops = ownDrops.length ? ownDrops : (monster?.drops ?? []);
  const products = listedIn(summon.products, form.id);

  return {
    id: form.id,
    name: form.name,
    ...(form.level === undefined ? {} : { level: form.level }),
    ...(image ? { image } : {}),
    ...(description ? { description } : {}),
    sheet,
    ...(Object.keys(summoning).length
      ? { summoning: summoning as ISummoning }
      : {}),
    powers: listedIn(summon.powers, form.id).filter(
      (p) => !use || !p.uses?.length || p.uses.includes(use)
    ),
    ...(drops.length ? { drops } : {}),
    ...(products.length ? { products } : {}),
  };
}

/** The texts of the species as one use reads them. */
export function speciesFor<
  T extends Pick<ISummon, 'summary' | 'description' | 'role' | 'overrides'>,
>(summon: T, use: TUse): T {
  const override: IUseOverride = summon.overrides?.[use] ?? {};
  const next = { ...summon };
  for (const key of ['summary', 'description', 'role'] as const) {
    if (override[key]) next[key] = override[key];
  }
  return next;
}

// ── Usage ──────────────────────────────────────────────────────────────────

export interface IResolvedCost {
  resource: string;
  amount?: TFormulaResult;
  text?: string;
}

export interface IResolvedLimit {
  max: TFormulaResult;
  per: IClassViewLimit['per'];
  label?: string;
  reset?: string;
  appliesTo?: string;
}

const INTEGER = { integer: true } as const;

const resolveCosts = (
  usage: ISummonUsage,
  context: IFormulaContext
): IResolvedCost[] =>
  (usage.costs ?? []).map(({ resource, amount, text }) => ({
    resource,
    ...(amount ? { amount: resolveFormula(amount, context, INTEGER) } : {}),
    ...(text ? { text } : {}),
  }));

const resolveLimits = (
  usage: ISummonUsage,
  context: IFormulaContext
): IResolvedLimit[] =>
  (usage.limits ?? []).map(({ max, ...limit }) => ({
    ...limit,
    max: resolveFormula(max, context, INTEGER),
  }));

/** What a reader sees of a result: an invalid one is only a dash. */
export const formulaReading = (result: TFormulaResult) =>
  result.state === 'number'
    ? String(result.value).replace('.', ',')
    : result.state === 'open'
      ? result.text
      : '—';

const costText = ({ resource, amount, text }: IResolvedCost) => {
  if (!amount) return text ?? resource;
  const base = `${formulaReading(amount)} ${resource}`;
  return text ? `${base} (${text})` : base;
};

export type ISummonPowerUsage = ISummonUsage & {
  range?: string;
  duration?: string;
};

/**
 * The shape `lib/classView/usage.ts` reads. A limit whose maximum still depends
 * on the summoner has no number to give, so it goes as text in `limitNote`.
 */
export function toPowerUsage(
  usage: ISummonPowerUsage,
  context: IFormulaContext = {}
): IPowerUsage {
  const { activations, activationMode, trigger, range, duration } = usage;
  const limits: IClassViewLimit[] = [];
  const notes: string[] = [];
  for (const { max, ...limit } of resolveLimits(usage, context)) {
    if (max.state === 'number') {
      limits.push({ ...limit, max: max.value });
      continue;
    }
    const count = `${formulaReading(max)} vezes`;
    const line = [
      limit.appliesTo ? `${limit.appliesTo}:` : '',
      count,
      limitPeriod(limit),
    ]
      .filter(Boolean)
      .join(' ');
    notes.push(limit.reset ? `${line} (${limit.reset})` : line);
  }
  const cost = resolveCosts(usage, context).map(costText).join(' + ');

  return {
    ...(activations ? { activations } : {}),
    ...(activationMode ? { activationMode } : {}),
    ...(trigger ? { trigger } : {}),
    ...(range ? { range } : {}),
    ...(duration ? { duration } : {}),
    ...(cost ? { cost } : {}),
    ...(limits.length ? { limits } : {}),
    ...(notes.length ? { limitNote: notes.join('; ') } : {}),
  };
}

// ── Sheet ──────────────────────────────────────────────────────────────────

export interface IResolvedMeasure {
  value?: TFormulaResult;
  note?: string;
}

export interface IResolvedAttribute {
  score: TFormulaResult;
  /** Only when the score is a number. */
  modifier?: number;
}

export interface IResolvedStat {
  value: TFormulaResult;
  note?: string;
}

export interface IResolvedSummoning {
  /** Ready for the usage components. */
  usage: IPowerUsage;
  costs: IResolvedCost[];
  limits: IResolvedLimit[];
  castRange?: IResolvedMeasure;
  maxDistance?: IResolvedMeasure;
  duration?: IResolvedMeasure & {
    unit: NonNullable<ISummoning['duration']>['unit'];
  };
  activeLimit?: IResolvedMeasure;
  requirements?: string;
  description?: string;
  dismissal?: string;
  turn?: string;
  endsWhen?: string;
  resummon?: ISummoning['resummon'];
}

export interface IResolvedPower {
  /** The stored power, for names and texts. */
  power: ISummonPower;
  usage: IPowerUsage;
  costs: IResolvedCost[];
  limits: IResolvedLimit[];
  values: (Omit<ISummonValue, 'formula'> & { value: TFormulaResult })[];
}

export interface IResolvedForm {
  form: IEffectiveForm;
  size?: string;
  area?: string;
  stats: Partial<Record<AttributeKey, IResolvedAttribute>>;
  hp?: IResolvedStat;
  ac?: IResolvedStat;
  speed: Partial<Record<TSpeedMode, TFormulaResult>>;
  speedNote?: string;
  savingThrows: { attribute: AttributeKey; value: TFormulaResult }[];
  skills: { name: string; value: TFormulaResult }[];
  defenses?: IDefenses;
  senses?: ISenses;
  languages: string[];
  summoning?: IResolvedSummoning;
  powers: IResolvedPower[];
}

const SPEED_MODES: TSpeedMode[] = ['walk', 'fly', 'swim', 'climb', 'burrow'];

const ATTRIBUTE_KEYS: AttributeKey[] = [
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
];

const measureOf = (
  measure: IMeasure,
  context: IFormulaContext,
  integer = false
): IResolvedMeasure => ({
  ...(measure.formula
    ? { value: resolveFormula(measure.formula, context, { integer }) }
    : {}),
  ...(measure.note ? { note: measure.note } : {}),
});

function summoningOf(
  summoning: ISummoning,
  context: IFormulaContext
): IResolvedSummoning {
  const {
    castRange,
    maxDistance,
    duration,
    activeLimit,
    requirements,
    description,
    dismissal,
    turn,
    endsWhen,
    resummon,
    ...spent
  } = summoning;
  // Its own `duration` is a measure, not the text the usage components show.
  return {
    usage: toPowerUsage(spent, context),
    costs: resolveCosts(summoning, context),
    limits: resolveLimits(summoning, context),
    ...(castRange ? { castRange: measureOf(castRange, context) } : {}),
    ...(maxDistance ? { maxDistance: measureOf(maxDistance, context) } : {}),
    ...(duration
      ? {
          duration: { ...measureOf(duration, context), unit: duration.unit },
        }
      : {}),
    ...(activeLimit
      ? { activeLimit: measureOf(activeLimit, context, true) }
      : {}),
    ...(requirements ? { requirements } : {}),
    ...(description ? { description } : {}),
    ...(dismissal ? { dismissal } : {}),
    ...(turn ? { turn } : {}),
    ...(endsWhen ? { endsWhen } : {}),
    ...(resummon ? { resummon } : {}),
  };
}

/**
 * Null when the form does not exist. Without `invoker`, formulas stay open. As
 * an animal, the numbers of the sheet belong to whoever is responsible.
 */
export function resolveSummon(
  summon: ISummonSource,
  formId?: string,
  invoker?: IInvokerContext,
  use?: TUse
): IResolvedForm | null {
  const form = effectiveForm(summon, formId, use);
  if (!form) return null;
  const { sheet } = form;
  const owner = use === 'animal' ? { ownerLabel: 'responsável' } : {};

  // The creature's attributes come first: they only read the summoner.
  const stats: IResolvedForm['stats'] = {};
  const creature: NonNullable<IFormulaContext['creature']> = {};
  for (const key of ATTRIBUTE_KEYS) {
    const formula = sheet.stats?.[key];
    if (!formula) continue;
    const score = resolveFormula(
      formula,
      { invoker, ...owner },
      { integer: true, variables: 'invoker', ...owner }
    );
    if (score.state === 'number') creature[key] = score.value;
    stats[key] = {
      score,
      ...(score.state === 'number'
        ? { modifier: modifierOf(score.value) }
        : {}),
    };
  }

  const context: IFormulaContext = { invoker, creature, ...owner };
  const whole = (formula: string) => resolveFormula(formula, context, INTEGER);
  const statOf = (stat: { formula: string; note?: string }): IResolvedStat => ({
    value: whole(stat.formula),
    ...(stat.note ? { note: stat.note } : {}),
  });

  const speed: IResolvedForm['speed'] = {};
  for (const mode of SPEED_MODES) {
    const formula = sheet.speed?.[mode];
    if (formula) speed[mode] = resolveFormula(formula, context);
  }

  return {
    form,
    ...(sheet.size ? { size: sheet.size } : {}),
    ...(sheet.area ? { area: sheet.area } : {}),
    stats,
    ...(sheet.hp?.formula ? { hp: statOf(sheet.hp) } : {}),
    ...(sheet.ac?.formula ? { ac: statOf(sheet.ac) } : {}),
    speed,
    ...(sheet.speed?.note ? { speedNote: sheet.speed.note } : {}),
    savingThrows: (sheet.savingThrows ?? []).map(({ attribute, formula }) => ({
      attribute,
      value: whole(formula),
    })),
    skills: (sheet.skills ?? []).map(({ name, formula }) => ({
      name,
      value: whole(formula),
    })),
    ...(sheet.defenses ? { defenses: sheet.defenses } : {}),
    ...(sheet.senses ? { senses: sheet.senses } : {}),
    languages: sheet.languages ?? [],
    ...(form.summoning
      ? { summoning: summoningOf(form.summoning, context) }
      : {}),
    powers: form.powers.map((power) => ({
      power,
      usage: toPowerUsage(power, context),
      costs: resolveCosts(power, context),
      limits: resolveLimits(power, context),
      values: (power.values ?? []).map(({ formula, ...value }) => ({
        ...value,
        value: resolveFormula(formula, context),
      })),
    })),
  };
}
