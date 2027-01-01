/**
 * Faith of a class with a faith rule. The sheet stores only what is spent
 * (`current`, absent = full pool) and what the staff overrode (`max`, `dc`);
 * the rest is derived on read. A permanent increase of the maximum never
 * recovers points, so every write that may move it carries `current` through
 * `faithToStore`. Pure.
 */

import type { IClassKit, IKitFaithRule } from '../../db/classes/classKit.d';
import { modifierOf } from '../stats';
import { toClassSheet, type IPlayerClassSource } from './fromPlayer';
import { slottedTechniques } from './slots';
import type { IClassSheet } from './types';

/** `faith` as the sheet stores it. */
export interface ISheetFaith {
  current?: number;
  max?: number;
  dc?: number;
}

/** What the sheet screens show. */
export interface IKitSheetFaith {
  current: number;
  max: number;
  ruleMax: number;
  dc?: number;
  ruleDc?: number;
}

export interface IFaithSource extends IPlayerClassSource {
  playerStats?: unknown;
  faith?: unknown;
}

const count = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : undefined;

export function storedFaith(value: unknown): ISheetFaith {
  const raw = (value ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    (['current', 'max', 'dc'] as const).flatMap((key) => {
      const n = count(raw[key]);
      return n === undefined ? [] : [[key, n]];
    })
  );
}

function faithModifier(rule: IKitFaithRule, stats: unknown): number {
  const stat = (stats as Record<string, unknown> | undefined)?.[
    rule.attribute
  ] as { modifier?: unknown; total?: unknown } | undefined;
  if (typeof stat?.modifier === 'number') return stat.modifier;
  return typeof stat?.total === 'number' ? modifierOf(stat.total) : 0;
}

export function faithRuleMax(
  rule: IKitFaithRule,
  kit: IClassKit,
  sheet: IClassSheet,
  modifier: number
): number {
  const normal =
    rule.base + Math.floor(sheet.level / rule.levelsPerPoint) + modifier;
  const held = new Set(slottedTechniques(kit, sheet).map((t) => t.powerId));
  return (
    Math.max(rule.min, normal) +
    (rule.bonuses ?? []).reduce(
      (sum, b) => sum + (held.has(b.powerId) ? b.amount : 0),
      0
    )
  );
}

/** Maximum in force on `source`; `undefined` for a class without Faith. */
export function faithMaxOf(
  kit: IClassKit,
  source: IFaithSource
): number | undefined {
  const rule = kit.faith;
  if (!rule) return undefined;
  return (
    storedFaith(source.faith).max ??
    faithRuleMax(
      rule,
      kit,
      toClassSheet(kit, source),
      faithModifier(rule, source.playerStats)
    )
  );
}

export function faithView(
  kit: IClassKit,
  source: IFaithSource,
  proficiency: number | undefined
): IKitSheetFaith | undefined {
  const rule = kit.faith;
  if (!rule) return undefined;
  const stored = storedFaith(source.faith);
  const modifier = faithModifier(rule, source.playerStats);
  const ruleMax = faithRuleMax(rule, kit, toClassSheet(kit, source), modifier);
  const max = stored.max ?? ruleMax;
  const ruleDc =
    proficiency === undefined ? undefined : 8 + proficiency + modifier;
  const dc = stored.dc ?? ruleDc;
  return {
    current: Math.min(stored.current ?? max, max),
    max,
    ruleMax,
    ...(dc !== undefined ? { dc } : {}),
    ...(ruleDc !== undefined ? { ruleDc } : {}),
  };
}

/**
 * The `faith` to write when a sheet goes from `before` to `after`: the points
 * held before, cut to the new maximum, with the overrides of `after`. `typed`
 * is a current value the staff wrote in this save. A `before` without Faith
 * starts full. `undefined` when `after` has no Faith.
 */
export function faithToStore(
  kit: IClassKit,
  before: IFaithSource | null,
  after: IFaithSource,
  typed?: number
): ISheetFaith | undefined {
  const max = faithMaxOf(kit, after);
  if (max === undefined) return undefined;
  const was = before ? faithMaxOf(kit, before) : undefined;
  const held =
    was === undefined
      ? max
      : Math.min(storedFaith(before?.faith).current ?? was, was);
  return {
    ...storedFaith(after.faith),
    current: Math.min(typed ?? held, max),
  };
}

/**
 * `faithToStore` for a level sealed, reopened or edited, with the same memory
 * as Chi and Mana (`carryReserve`): what does not fit under the maximum is
 * held while a level is `open` and dropped otherwise. `held` in the result is
 * the new `reserveHeld.faith`.
 */
export function carryFaith(
  kit: IClassKit,
  before: IFaithSource,
  after: IFaithSource,
  held: number | undefined,
  open: boolean
): { faith?: ISheetFaith; held?: number } {
  const max = faithMaxOf(kit, after);
  if (max === undefined) return {};
  const was = faithMaxOf(kit, before);
  const value =
    was === undefined
      ? (held ?? max)
      : Math.min(storedFaith(before.faith).current ?? was, was) + (held ?? 0);
  return {
    faith: { ...storedFaith(after.faith), current: Math.min(value, max) },
    ...(open && value > max ? { held: value - max } : {}),
  };
}
