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
  TSpeedMode,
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

// ── Inheritance ────────────────────────────────────────────────────────────

export interface IEffectiveForm {
  id: string;
  name: string;
  level?: number;
  image?: string;
  /** Only the form's own text: never inherited. */
  description?: string;
  sheet: Partial<ISummonSheet>;
  summoning?: ISummoning;
  powers: ISummonPower[];
}

/** An absent field never erases what came before. */
const present = <T extends object>(value: T | undefined): Partial<T> =>
  Object.fromEntries(
    Object.entries(value ?? {}).filter(([, v]) => v !== undefined && v !== null)
  ) as Partial<T>;

/** Without `formId`, the initial form. Null when the form does not exist. */
export function effectiveForm(
  summon: Pick<ISummon, 'forms' | 'summoning' | 'powers'>,
  formId?: string
): IEffectiveForm | null {
  const index = formId ? summon.forms.findIndex((f) => f.id === formId) : 0;
  const form: ISummonForm | undefined = summon.forms[index];
  if (!form) return null;

  const chain = summon.forms.slice(0, index + 1);
  const sheet = chain.reduce<Partial<ISummonSheet>>(
    (all, f) => ({ ...all, ...present(f.sheet) }),
    {}
  );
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
  const image = chain.reduce<string | undefined>(
    (last, f) => f.image || last,
    undefined
  );

  return {
    id: form.id,
    name: form.name,
    ...(form.level === undefined ? {} : { level: form.level }),
    ...(image ? { image } : {}),
    ...(form.description ? { description: form.description } : {}),
    sheet,
    ...(Object.keys(summoning).length
      ? { summoning: summoning as ISummoning }
      : {}),
    powers: (summon.powers ?? []).filter(
      (p) => !p.formIds?.length || p.formIds.includes(form.id)
    ),
  };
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

/** Null when the form does not exist. Without `invoker`, formulas stay open. */
export function resolveSummon(
  summon: Pick<ISummon, 'forms' | 'summoning' | 'powers'>,
  formId?: string,
  invoker?: IInvokerContext
): IResolvedForm | null {
  const form = effectiveForm(summon, formId);
  if (!form) return null;
  const { sheet } = form;

  // The creature's attributes come first: they only read the summoner.
  const stats: IResolvedForm['stats'] = {};
  const creature: NonNullable<IFormulaContext['creature']> = {};
  for (const key of ATTRIBUTE_KEYS) {
    const formula = sheet.stats?.[key];
    if (!formula) continue;
    const score = resolveFormula(
      formula,
      { invoker },
      { integer: true, variables: 'invoker' }
    );
    if (score.state === 'number') creature[key] = score.value;
    stats[key] = {
      score,
      ...(score.state === 'number'
        ? { modifier: modifierOf(score.value) }
        : {}),
    };
  }

  const context: IFormulaContext = { invoker, creature };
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
