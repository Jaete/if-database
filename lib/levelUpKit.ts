/**
 * Level-up of a class 2.0 as pure state changes: seal, undo, late archetype and
 * the die pools. No database; `services/levelUpKit.service.ts` reads and writes.
 */

import type { IClassKit } from '../db/classes/classKit.d';
import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import type { IClassPicks } from '../db/players/player.d';
import {
  chooseArchetype,
  isTechnique,
  maxHp,
  hitDieSides,
  hpDieOf,
  classEnergyAttribute,
  energyAttributeAt,
  energyDieAt,
  maxEnergy,
  manaRuleOf,
  shiftPool,
  pickChoice,
  pickTechnique,
  retrainedAt,
  isGeneralSlot,
  slotLevels,
  sheetPendings,
  toClassSheet,
  universalGains,
  type IClassSheet,
  type ISheetChoice,
  type ISheetTechnique,
  type TRetrainPick,
  type TRulesResult,
} from './classRules';
import { isTechniquePick } from './classRules/shape';
import {
  ATTRIBUTE_CAP,
  ATTRIBUTE_KEYS,
  ATTRIBUTE_LABELS,
  addAttributePoints,
  hpGainOf,
  type IKitSealChoices,
  type IKitUndo,
  type ILevelLock,
  type IPlanTalent,
  type TRollMode,
} from './levelUp';
import { shiftSkills } from './skills';
import { modifierOf, type AttributeKey } from './stats';
import { MAX_LEVEL } from './xp';

export class KitRuleError extends Error {}

/** The choice set whose options are the weapon categories of the catalog. */
export const WEAPON_FAMILY_SET = 'familias-de-armas';

/** The kit with its weapon families closed over the item catalog. */
export function withWeaponFamilies(
  kit: IClassKit,
  families: readonly string[]
): IClassKit {
  return {
    ...kit,
    choiceSets: kit.choiceSets.map((set) =>
      set.id === WEAPON_FAMILY_SET
        ? {
            ...set,
            freeText: false,
            options: families.map((name) => ({ id: name, name })),
          }
        : set
    ),
  };
}

export interface IKitState {
  level: number;
  archetypeSlug: string | null;
  picks: IClassPicks;
  talents: { key: string; level: number; name: string; source?: string }[];
  stats: Record<
    string,
    { base?: number; total?: number; [key: string]: unknown } | undefined
  >;
  /** Maximum HP; absent on a sheet that never had one. */
  hp?: number;
  chi?: { current: number; max: number };
  mana?: { current: number; max: number };
  /**
   * Points of a reserve that no maximum shows right now: what was clamped while
   * a level is open, or what a lost reserve held. Stored as `reserveHeld`.
   * Faith is only carried along here (see `carryFaith`).
   */
  held?: Partial<Record<TReserve | 'faith', number>>;
  proficiencyBonus?: number;
  skills: Record<string, unknown>[];
  locks: ILevelLock[];
}

export type TReserve = 'chi' | 'mana';

export interface IKitRace {
  slug?: string;
  choice?: ICitizenRaceChoice;
  noChi?: boolean;
  size?: string;
}

export const kitSheetOf = (
  kit: IClassKit,
  state: IKitState,
  race: IKitRace,
  level: number = state.level
): IClassSheet => {
  const sheet = toClassSheet(
    kit,
    {
      level,
      raceChoice: race.choice,
      archetype: state.archetypeSlug ? { slug: state.archetypeSlug } : null,
      classPicks: state.picks,
    },
    race.slug
  );
  if (race.noChi) sheet.race.noChi = true;
  if (race.size) sheet.race.size = race.size;
  return sheet;
};

export const picksOf = (sheet: IClassSheet): IClassPicks => ({
  techniques: sheet.techniques,
  choices: sheet.choices,
  ...(sheet.archetype
    ? { archetypeChosenAtLevel: sheet.archetype.chosenAtLevel }
    : {}),
  ...(sheet.retrainClosed ? { retrainClosed: true } : {}),
});

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** The sheet document → the state the level-up works on. */
export function kitStateOf(player: Record<string, unknown>): IKitState {
  const combat = isRecord(player.combat) ? player.combat : {};
  const hp = isRecord(combat.hp) ? Number(combat.hp.value) : NaN;
  const chi = isRecord(player.chi) ? player.chi : null;
  const mana = isRecord(player.mana) ? player.mana : null;
  const archetype = isRecord(player.archetype) ? player.archetype : null;
  const proficiencies = isRecord(player.proficiencies)
    ? player.proficiencies
    : {};
  const stored = isRecord(player.reserveHeld) ? player.reserveHeld : {};
  const held = Object.fromEntries(
    (['chi', 'mana', 'faith'] as const).flatMap((name) =>
      typeof stored[name] === 'number' ? [[name, stored[name]]] : []
    )
  ) as NonNullable<IKitState['held']>;
  return {
    level: Math.max(1, Math.floor(Number(player.level) || 1)),
    archetypeSlug:
      typeof archetype?.slug === 'string' && archetype.slug
        ? archetype.slug
        : null,
    picks: isRecord(player.classPicks)
      ? (player.classPicks as IClassPicks)
      : {},
    talents: asArray<IKitState['talents'][number]>(player.talents),
    stats: isRecord(player.playerStats)
      ? (player.playerStats as IKitState['stats'])
      : {},
    ...(hp ? { hp } : {}),
    ...(chi && Number(chi.max) > 0
      ? { chi: { max: Number(chi.max), current: Number(chi.current) || 0 } }
      : {}),
    // A reserve of 0 is still a reserve: the staff may give one by hand.
    ...(mana
      ? {
          mana: {
            max: Number(mana.max) || 0,
            current: Number(mana.current) || 0,
          },
        }
      : {}),
    ...(Object.keys(held).length ? { held } : {}),
    ...(typeof player.proficiencyBonus === 'number'
      ? { proficiencyBonus: player.proficiencyBonus }
      : {}),
    skills: asArray<Record<string, unknown>>(proficiencies.skills),
    locks: asArray<ILevelLock>(player.levelLocks),
  };
}

// ── Die pools ────────────────────────────────────────────

export type TPool = 'hp' | 'energy' | 'mana';

/** Die of a pool of the class; `null` when the class has no such pool. */
export function poolDie(kit: IClassKit, pool: TPool): number | null {
  if (pool === 'hp') return hitDieSides(kit.hitDie);
  // Mana belongs to archetypes, never to the class (see `poolDieAt`).
  if (pool === 'mana') return null;
  // Only Chi has a confirmed rule (CON); no other energy is rolled.
  return /chi/i.test(`${kit.energyDie ?? ''} ${kit.resourceLabel ?? ''}`)
    ? hitDieSides(kit.energyDie)
    : null;
}

export const attrModOf = (stats: IKitState['stats'], key: AttributeKey) =>
  modifierOf(Number(stats[key]?.total ?? stats[key]?.base ?? 10));

export const conModOf = (stats: IKitState['stats']) => attrModOf(stats, 'con');

/**
 * Die of a pool at a level with an archetype. Chi changes with the archetype but
 * the class must have the pool; Mana comes from the archetype alone, and has no
 * roll on its first eligible level.
 */
export function poolDieAt(
  kit: IClassKit,
  pool: TPool,
  level: number,
  archetypeSlug: string | null
): number | null {
  if (pool === 'mana') {
    const rule = manaRuleOf(kit, archetypeSlug);
    return rule && level > rule.fromLevel ? rule.die : null;
  }
  if (pool === 'hp') return hpDieOf(kit, archetypeSlug);
  const die = poolDie(kit, pool);
  return die && pool === 'energy'
    ? energyDieAt(kit, die, archetypeSlug, level)
    : die;
}

const sealedAt = (state: IKitState, level: number) =>
  state.locks.find((l) => l.level === level && l.status === 'sealed');

/** Levels 2 up to the state's. */
const levelsOf = <T>(state: IKitState, of: (level: number) => T): T[] =>
  Array.from({ length: Math.max(0, state.level - 1) }, (_, i) => of(i + 2));

const isRoll = (
  record: { mode: string; base: number } | undefined,
  die: number
) => record?.mode === 'roll' && record.base >= 1 && record.base <= die;

/** Die results of HP; `null` = half or unknown. */
const hpRollsOf = (state: IKitState, die: number) =>
  levelsOf(state, (level) => {
    const record = sealedAt(state, level)?.hp;
    return isRoll(record, die) ? Number(record!.base) : null;
  });

/** Maximum HP of the state, every level on the die of its archetype. */
function theoreticalHp(kit: IClassKit, state: IKitState): number | null {
  const die = hpDieOf(kit, state.archetypeSlug);
  return die ? maxHp(die, hpRollsOf(state, die), conModOf(state.stats)) : null;
}

/**
 * The stored maximum HP moved by what the theoretical one moves from `before`
 * to `after` (CON, archetype die), keeping a manual adjustment.
 */
export function shiftHpMax(
  kit: IClassKit,
  before: IKitState,
  after: IKitState
): IKitState {
  const was = theoreticalHp(kit, before);
  const now = theoreticalHp(kit, after);
  if (!before.hp || was === null || now === null) return after;
  return { ...after, hp: Math.max(0, before.hp + now - was) };
}

/** The attribute of the Chi of `level` on this state. */
export const chiAttributeAt = (
  kit: IClassKit,
  state: IKitState,
  level: number
): AttributeKey =>
  energyAttributeAt(kit, state.archetypeSlug, level, state.picks?.choices);

const chiModAt = (kit: IClassKit, state: IKitState, level: number) =>
  attrModOf(state.stats, chiAttributeAt(kit, state, level));

/** Modifier of an archetype that replaces the class's attribute at `level`. */
function swappedChiMod(kit: IClassKit, state: IKitState, level: number) {
  return chiAttributeAt(kit, state, level) ===
    classEnergyAttribute(state.picks?.choices)
    ? undefined
    : chiModAt(kit, state, level);
}

/** Maximum Chi of the state, on the die of its archetype at each level. */
function theoreticalEnergy(kit: IClassKit, state: IKitState, classDie: number) {
  const records = levelsOf(state, (level) => {
    const record = sealedAt(state, level)?.energy;
    if (!record) return null;
    const die = record.die ?? classDie;
    if (record.mode !== 'roll') return { die, roll: null };
    return isRoll(record, die) ? { die, roll: Number(record.base) } : null;
  });
  return maxEnergy(
    classDie,
    records,
    (level) => energyDieAt(kit, classDie, state.archetypeSlug, level),
    chiModAt(kit, state, 1),
    (level) => swappedChiMod(kit, state, level)
  );
}

/**
 * Maximum Mana of the state: the whole die on the first eligible level, then
 * each level's roll or half. `null` without a Mana archetype at that level.
 */
export function theoreticalMana(
  kit: IClassKit,
  state: IKitState
): number | null {
  const rule = manaRuleOf(kit, state.archetypeSlug);
  if (!rule || state.level < rule.fromLevel) return null;
  const records = Array.from(
    { length: state.level - rule.fromLevel },
    (_, i) => {
      const record = sealedAt(state, rule.fromLevel + 1 + i)?.mana;
      if (record?.mode !== 'roll') return null;
      const die = record.die ?? rule.die;
      return isRoll(record, die) ? { die, roll: Number(record.base) } : null;
    }
  );
  return maxEnergy(
    rule.die,
    records,
    () => rule.die,
    attrModOf(state.stats, rule.attribute)
  );
}

/** A reopened level still waits to be sealed again. */
export const hasOpenLevel = (state: IKitState): boolean =>
  state.locks.some((l) => l.status === 'reopened' && l.level > state.level);

/**
 * The narrator's rule for Chi and Mana: no level, attribute or archetype change
 * gives points back. A reserve is worth its current points plus the held ones,
 * shows what fits under `max`, and only the first one ever starts full. What
 * does not fit is kept while a level is open and dropped otherwise.
 * `max` undefined = the reserve is lost, and remembered.
 */
function carryReserve(
  before: IKitState,
  after: IKitState,
  name: TReserve,
  max: number | undefined
): IKitState {
  const pool = before[name];
  const held = before.held?.[name];
  const value = pool ? pool.current + (held ?? 0) : held;
  let next: { current: number; max: number } | undefined;
  let keep: number | undefined;
  if (max === undefined) {
    keep = value;
  } else {
    const total = value ?? max;
    next = { max, current: Math.max(0, Math.min(total, max)) };
    if (hasOpenLevel(after) && total > max) keep = total - max;
  }
  const rest = { ...after.held };
  delete rest[name];
  if (keep !== undefined) rest[name] = keep;
  return {
    ...after,
    [name]: next,
    held: Object.keys(rest).length ? rest : undefined,
  };
}

/**
 * Mana after a change that seals no level (attribute, archetype). Losing the
 * archetype that gives the reserve removes it; a reserve the staff gave by hand
 * (no rule behind it) stays.
 */
export function shiftManaMax(
  kit: IClassKit,
  before: IKitState,
  after: IKitState
): IKitState {
  const was = theoreticalMana(kit, before);
  const now = theoreticalMana(kit, after);
  if (now === null) {
    return was === null
      ? after
      : carryReserve(before, after, 'mana', undefined);
  }
  if (was === null) return carryReserve(before, after, 'mana', now);
  // Missing with a rule: the next seal brings it.
  if (!before.mana) return after;
  return { ...after, mana: shiftPool(before.mana, now - was) };
}

/** The reserve after sealing, editing or undoing a level. */
function rebalanceMana(
  kit: IClassKit,
  before: IKitState,
  after: IKitState
): IKitState {
  const was = theoreticalMana(kit, before);
  const now = theoreticalMana(kit, after);
  if (now === null) {
    return was === null
      ? { ...after, mana: before.mana }
      : carryReserve(before, after, 'mana', undefined);
  }
  // A manual staff adjustment on the maximum stays.
  const max =
    was !== null && before.mana
      ? Math.max(0, before.mana.max + now - was)
      : now;
  return carryReserve(before, after, 'mana', max);
}

/**
 * The maximum Chi moved by what the sheet's theoretical maximum moves from
 * `before` to `after` (CON, archetype), keeping a manual adjustment. For changes
 * that seal no level: current never goes up.
 */
export function shiftEnergyMax(
  kit: IClassKit,
  before: IKitState,
  after: IKitState
): IKitState {
  const die = poolDie(kit, 'energy');
  if (!die || !before.chi?.max) return after;
  const delta =
    theoreticalEnergy(kit, after, die) - theoreticalEnergy(kit, before, die);
  return { ...after, chi: shiftPool(before.chi, delta) };
}

/**
 * A permanent attribute or archetype change outside a level (staff edit): the
 * maximums move at once and spent points are not recovered. Only what moved is
 * returned; a missing pool is computed whole by the next seal, except Mana of a
 * newly taken archetype, which starts full. `mana: null` = the reserve goes.
 */
export function conEditPools(
  kit: IClassKit,
  state: IKitState,
  stats: IKitState['stats'],
  archetypeSlug: string | null = state.archetypeSlug,
  picks: IClassPicks = state.picks
): Pick<IKitState, 'hp' | 'chi'> & {
  mana?: IKitState['mana'] | null;
  held?: IKitState['held'] | null;
} {
  const oldMod = conModOf(state.stats);
  const newMod = conModOf(stats);
  const out: ReturnType<typeof conEditPools> = {};
  const moved = { ...state, stats, archetypeSlug, picks };
  const { mana, held } = shiftManaMax(kit, state, moved);
  if (held?.mana !== state.held?.mana) out.held = held ?? null;
  if (mana?.max !== state.mana?.max || mana?.current !== state.mana?.current) {
    out.mana = mana ?? null;
  }
  // Chi may follow an attribute other than CON, chosen or from the archetype.
  const chiMoved = Array.from(
    { length: state.level },
    (_, i) => chiModAt(kit, state, i + 1) !== chiModAt(kit, moved, i + 1)
  ).some(Boolean);
  if (oldMod === newMod && archetypeSlug === state.archetypeSlug && !chiMoved) {
    return out;
  }
  const { hp } = shiftHpMax(kit, state, moved);
  if (state.hp && hp !== state.hp) out.hp = hp;
  if (state.chi?.max) {
    const { chi } = shiftEnergyMax(kit, state, moved);
    if (poolDie(kit, 'energy')) out.chi = chi;
  }
  return out;
}

/**
 * Moves HP, Chi and Mana from what `before` gives to what `after` gives, which
 * makes a CON change retroactive and keeps a manual staff adjustment. A level
 * sealed, edited or reopened moves maximums only (see `carryReserve`).
 */
export function rebalancePools(
  kit: IClassKit,
  before: IKitState,
  after: IKitState
): IKitState {
  let next = { ...after };
  const max = theoreticalHp(kit, after);
  if (max !== null) {
    next.hp = before.hp ? shiftHpMax(kit, before, after).hp : max;
  }
  const die = poolDie(kit, 'energy');
  if (die) {
    const max = before.chi?.max
      ? Math.max(
          0,
          before.chi.max +
            theoreticalEnergy(kit, after, die) -
            theoreticalEnergy(kit, before, die)
        )
      : theoreticalEnergy(kit, after, die);
    next = carryReserve(before, next, 'chi', max);
  }
  return rebalanceMana(kit, before, next);
}

// ── Input ────────────────────────────────────────────────

type Doc = Record<string, unknown>;
const isRecord = (v: unknown): v is Doc =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown, what: string): unknown[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 100) {
    throw new KitRuleError(`${what}: lista inválida.`);
  }
  return Array.from(v);
};

const technique = (value: unknown): TRetrainPick => {
  if (!isTechniquePick(value)) {
    throw new KitRuleError('Escolha de técnica inválida.');
  }
  const { slotLevel, powerId, option } = value as TRetrainPick;
  return { slotLevel, powerId, ...(option ? { option } : {}) };
};

const choice = (value: unknown): ISheetChoice => {
  if (
    !isRecord(value) ||
    typeof value.setId !== 'string' ||
    typeof value.optionId !== 'string'
  ) {
    throw new KitRuleError('Escolha inválida.');
  }
  return { setId: value.setId, optionId: value.optionId };
};

const rollMode = (value: unknown, label: string): TRollMode => {
  const mode = isRecord(value) ? value.mode : undefined;
  if (mode !== 'roll' && mode !== 'fixed') {
    throw new KitRuleError(`${label}: escolha entre metade e rolagem.`);
  }
  return mode;
};

/** The raw body with only the known fields, types checked. */
export function parseKitChoices(raw: unknown): IKitSealChoices {
  if (!isRecord(raw)) throw new KitRuleError('Escolhas inválidas.');
  const attributes: Partial<Record<AttributeKey, number>> = {};
  if (isRecord(raw.attributes)) {
    for (const [key, value] of Object.entries(raw.attributes)) {
      const n = Number(value);
      if (
        !ATTRIBUTE_KEYS.includes(key as AttributeKey) ||
        !Number.isInteger(n) ||
        n < 0 ||
        n > 20
      ) {
        throw new KitRuleError('Pontos de atributo inválidos.');
      }
      if (n) attributes[key as AttributeKey] = n;
    }
  }
  const talentKeys = list(raw.talentKeys, 'Talentos').map((k) => {
    if (typeof k !== 'string') throw new KitRuleError('Talento inválido.');
    return k;
  });
  if (
    raw.archetypeId !== undefined &&
    raw.archetypeId !== null &&
    typeof raw.archetypeId !== 'string'
  ) {
    throw new KitRuleError('Arquétipo inválido.');
  }
  return {
    techniques: list(raw.techniques, 'Técnicas').map(technique),
    ...(raw.archetypeId ? { archetypeId: raw.archetypeId as string } : {}),
    ...(raw.retrain !== undefined && raw.retrain !== null
      ? { retrain: list(raw.retrain, 'Retreinamento').map(technique) }
      : {}),
    choices: list(raw.choices, 'Escolhas').map(choice),
    attributes,
    talentKeys,
    hp: { mode: rollMode(raw.hp, 'Vida') },
    ...(isRecord(raw.energy)
      ? { energy: { mode: rollMode(raw.energy, 'Chi') } }
      : {}),
    ...(isRecord(raw.mana)
      ? { mana: { mode: rollMode(raw.mana, 'Mana') } }
      : {}),
  };
}

// ── Picks ────────────────────────────────────────────────

/**
 * The sheet without the techniques that left the class (or became a reserved
 * piece, which nobody but the staff sees), and their slots.
 */
export function withoutGone(kit: IClassKit, sheet: IClassSheet) {
  const stays = sheet.techniques.filter((t) =>
    kit.powers.some(
      (p) => p.id === t.powerId && isTechnique(p) && p.status !== 'reserved'
    )
  );
  return {
    sheet: { ...sheet, techniques: stays },
    gone: sheet.techniques
      .filter((t) => !stays.includes(t))
      .map((t) => t.slotLevel),
  };
}

/**
 * The owner may swap a technique that left the class: only the gone ones at the
 * slot levels being picked leave the sheet, one per pick.
 */
export function freeGoneSlots(
  kit: IClassKit,
  sheet: IClassSheet,
  slots: readonly number[]
): IClassSheet {
  const stays = new Set(withoutGone(kit, sheet).sheet.techniques);
  const left = [...slots];
  return {
    ...sheet,
    techniques: sheet.techniques.filter((t) => {
      if (stays.has(t)) return true;
      const at = left.indexOf(t.slotLevel);
      if (at < 0) return true;
      left.splice(at, 1);
      return false;
    }),
  };
}

const unwrap = (result: TRulesResult): IClassSheet => {
  if (!result.ok) throw new KitRuleError(result.errors.join(' '));
  return result.sheet;
};

/**
 * A hidden piece must look as if it did not exist, so the engine never gets to
 * name it in an error.
 */
export interface IVisibleIds {
  powers: ReadonlySet<string>;
  archetypes: ReadonlySet<string>;
}

const assertVisible = (
  visible: IVisibleIds,
  archetypeId: string | undefined,
  picks: readonly TRetrainPick[]
) => {
  if (archetypeId && !visible.archetypes.has(archetypeId)) {
    throw new KitRuleError('Arquétipo inexistente nesta classe.');
  }
  if (picks.some((p) => !visible.powers.has(p.powerId))) {
    throw new KitRuleError('Técnica inexistente nesta classe.');
  }
};

/** Staff picks: only that the pieces exist, no rule. */
export function staffTechnique(
  kit: IClassKit,
  pick: TRetrainPick
): ISheetTechnique {
  const power = kit.powers.find((p) => p.id === pick.powerId);
  if (!power || !isTechnique(power)) {
    throw new KitRuleError('Técnica inexistente nesta classe.');
  }
  return { ...pick, acquiredAtLevel: pick.slotLevel };
}

const samePower = (a: TRetrainPick, b: TRetrainPick) =>
  a.powerId === b.powerId && (a.option ?? '') === (b.option ?? '');

/** Where `pick` sits in its slot level; else any other of that level. */
const inSlot = (list: readonly TRetrainPick[], pick: TRetrainPick) => {
  const at = list.findIndex(
    (t) => t.slotLevel === pick.slotLevel && samePower(t, pick)
  );
  return at >= 0
    ? at
    : list.findLastIndex((t) => t.slotLevel === pick.slotLevel);
};

/**
 * The staff's picks over the techniques of a sheet: each one takes a free slot
 * of its level, or the place of what holds it, so a slot never has two. A
 * retraining (`replace`) rewrites only the slots it lists.
 */
function staffPlace(
  kit: IClassKit,
  held: readonly ISheetTechnique[],
  picks: readonly TRetrainPick[],
  replace: boolean,
  sealed: readonly TRetrainPick[] = [],
  level = 0,
  archetypeId?: string
): ISheetTechnique[] {
  const slots = slotLevels(kit, MAX_LEVEL, archetypeId);
  const kept = [...held];
  // What a lock already holds stays, even after it left the class.
  const passes = [...sealed];
  if (replace) {
    for (const pick of picks) {
      const at = inSlot(kept, pick);
      if (at >= 0) kept.splice(at, 1);
    }
  }
  for (const pick of picks) {
    const known = held.find((t) => samePower(t, pick));
    const at = passes.findIndex(
      (t) => t.slotLevel === pick.slotLevel && samePower(t, pick)
    );
    const next =
      at < 0
        ? staffTechnique(kit, pick)
        : (passes.splice(at, 1), { ...pick, acquiredAtLevel: pick.slotLevel });
    if (known) {
      next.acquiredAtLevel = Math.min(known.acquiredAtLevel, pick.slotLevel);
    }
    if (replace) {
      const power = kit.powers.find((p) => p.id === next.powerId);
      if (power) {
        next.acquiredAtLevel = retrainedAt(
          power,
          pick.slotLevel,
          level,
          next.acquiredAtLevel
        );
      }
    }
    const room = slots.filter((s) => s === pick.slotLevel).length || 1;
    if (kept.filter((t) => t.slotLevel === pick.slotLevel).length >= room) {
      kept.splice(inSlot(kept, pick), 1);
    }
    kept.push(next);
  }
  return kept;
}

function staffChoice(kit: IClassKit, value: ISheetChoice): ISheetChoice {
  if (!kit.choiceSets.some((s) => s.id === value.setId)) {
    throw new KitRuleError('Escolha de um conjunto que não existe.');
  }
  return value;
}

interface IPickInput {
  archetypeId?: string;
  retrain?: TRetrainPick[];
  choices?: ISheetChoice[];
  techniques?: TRetrainPick[];
  /** Staff edit of a sealed level: the picks its lock holds. */
  held?: TRetrainPick[];
}

/** Archetype, then level choices, then techniques, over one sheet. */
export function applyPicks(
  kit: IClassKit,
  sheet: IClassSheet,
  input: IPickInput,
  visible: IVisibleIds,
  isStaff: boolean
): IClassSheet {
  const { archetypeId, retrain } = input;
  if (retrain && !archetypeId) {
    throw new KitRuleError(
      'O retreinamento só ocorre na escolha do arquétipo.'
    );
  }
  if (!isStaff) {
    assertVisible(visible, archetypeId, [
      ...(input.techniques ?? []),
      ...(retrain ?? []),
    ]);
  }
  let next = sheet;
  if (archetypeId) {
    if (!isStaff) {
      // A retraining only sees what the owner sees: a technique that left the
      // class keeps its slot, outside of the swap.
      const seen = retrain ? withoutGone(kit, next).sheet : next;
      const hidden = next.techniques.filter(
        (t) => !seen.techniques.includes(t)
      );
      // The retraining is judged with the choices of this same request (a
      // mastery marked now); the loop below still validates each one of them,
      // over the retrained techniques.
      const drafted = retrain
        ? { ...seen, choices: [...seen.choices, ...(input.choices ?? [])] }
        : seen;
      const chosen = unwrap(
        chooseArchetype(kit, drafted, archetypeId, retrain ? { retrain } : {})
      );
      next = {
        ...chosen,
        choices: seen.choices,
        techniques: [...chosen.techniques, ...hidden],
      };
    } else {
      if (!kit.archetypes.some((a) => a.id === archetypeId)) {
        throw new KitRuleError('Arquétipo inexistente nesta classe.');
      }
      next = {
        ...next,
        archetype: { id: archetypeId, chosenAtLevel: next.level },
        retrainClosed: true,
        ...(retrain
          ? {
              techniques: staffPlace(
                kit,
                next.techniques,
                retrain,
                true,
                input.held,
                next.level,
                archetypeId
              ),
            }
          : {}),
      };
    }
  }
  // A set within another is judged once its parent is on the sheet.
  const nested = (c: ISheetChoice) =>
    Number(!!kit.choiceSets.find((s) => s.id === c.setId)?.within);
  for (const item of [...(input.choices ?? [])].sort(
    (a, b) => nested(a) - nested(b)
  )) {
    next = isStaff
      ? { ...next, choices: [...next.choices, staffChoice(kit, item)] }
      : unwrap(pickChoice(kit, next, item.setId, item.optionId));
  }
  for (const pick of input.techniques ?? []) {
    next = isStaff
      ? {
          ...next,
          techniques: staffPlace(
            kit,
            next.techniques,
            [pick],
            false,
            input.held,
            0,
            next.archetype?.id
          ),
        }
      : unwrap(pickTechnique(kit, next, pick));
  }
  return next;
}

// ── Delta of a seal ──────────────────────────────────────

const sameTechnique = (a: ISheetTechnique, b: ISheetTechnique) =>
  a.slotLevel === b.slotLevel &&
  a.powerId === b.powerId &&
  (a.option ?? '') === (b.option ?? '') &&
  a.acquiredAtLevel === b.acquiredAtLevel;
const sameChoice = (a: ISheetChoice, b: ISheetChoice) =>
  a.setId === b.setId && a.optionId === b.optionId;

/** `items` without one match of each of `taken`; `rest` had no match. */
function without<T>(
  items: readonly T[],
  taken: readonly T[],
  same: (a: T, b: T) => boolean
) {
  const left = [...items];
  const rest: T[] = [];
  for (const item of taken) {
    const i = left.findIndex((x) => same(x, item));
    if (i < 0) rest.push(item);
    else left.splice(i, 1);
  }
  return { left, rest };
}

function undoOf(before: IClassSheet, after: IClassSheet): IKitUndo {
  return {
    added: without(after.techniques, before.techniques, sameTechnique).left,
    removed: without(before.techniques, after.techniques, sameTechnique).left,
    choices: without(after.choices, before.choices, sameChoice).left,
    ...(after.archetype && !before.archetype
      ? {
          archetype: {
            id: after.archetype.id,
            retrainClosedBefore: !!before.retrainClosed,
          },
        }
      : {}),
  };
}

/** Two changes of the same level, one after the other. */
function mergeUndo(first: IKitUndo, then: IKitUndo): IKitUndo {
  const { left: added, rest } = without(
    first.added,
    then.removed,
    sameTechnique
  );
  const archetype = then.archetype ?? first.archetype;
  return {
    added: [...added, ...then.added],
    removed: [...first.removed, ...rest],
    choices: [...first.choices, ...then.choices],
    ...(archetype ? { archetype } : {}),
  };
}

/**
 * Takes out of the state what the lock of a level put there. Only what is still
 * as the seal left it is touched: a later staff edit stays. HP and Chi are not
 * moved here (see `rebalancePools`).
 *
 * `keepGeneralSlots` is for an edit, where the archetype may well stay: what
 * fills the slots it gives is only settled once the level is sealed again.
 */
export function undoKitLock(
  kit: IClassKit,
  state: IKitState,
  lock: ILevelLock,
  keepGeneralSlots = false
): IKitState {
  const next: IKitState = {
    ...state,
    locks: state.locks.filter((l) => l.level !== lock.level),
  };
  const talents = [...state.talents];
  for (const key of lock.undo.talentKeys) {
    const at = talents.findIndex(
      (t) => t.key === key && t.level === lock.level
    );
    if (at >= 0) talents.splice(at, 1);
  }
  next.talents = talents;

  const points = Object.entries(lock.undo.attributePoints);
  if (points.length) {
    next.stats = addAttributePoints(
      state.stats,
      Object.fromEntries(points.map(([k, v]) => [k, -(v ?? 0)]))
    ) as unknown as IKitState['stats'];
  }
  const proficiency = lock.undo.proficiencyBefore;
  if (proficiency !== undefined) {
    if (state.proficiencyBonus !== undefined) {
      next.skills = shiftSkills(
        state.skills,
        state.proficiencyBonus,
        proficiency
      );
    }
    next.proficiencyBonus = proficiency;
  }

  const undo = lock.undo.kit;
  if (!undo) return next;
  const picks = { ...state.picks };
  const techniques = without(
    picks.techniques ?? [],
    undo.added,
    sameTechnique
  ).left;
  const slots = slotLevels(kit, lock.level, state.archetypeSlug ?? undefined);
  const count = (items: { slotLevel: number }[], level: number) =>
    items.filter((t) => t.slotLevel === level).length;
  for (const old of undo.removed) {
    const room = slots.filter((s) => s === old.slotLevel).length;
    if (count(techniques, old.slotLevel) < room) techniques.push(old);
  }
  picks.techniques = techniques;
  picks.choices = without(picks.choices ?? [], undo.choices, sameChoice).left;
  if (undo.archetype && state.archetypeSlug === undo.archetype.id) {
    next.archetypeSlug = null;
    delete picks.archetypeChosenAtLevel;
    delete picks.retrainClosed;
    if (undo.archetype.retrainClosedBefore) picks.retrainClosed = true;
    // The general slots the archetype gave go with it, also the ones filled
    // after the seal.
    if (!keepGeneralSlots) {
      picks.techniques = techniques.filter(
        (t) => !isGeneralSlot(kit, t.slotLevel)
      );
    }
  }
  next.picks = picks;
  return next;
}

// ── Edit of a sealed level ───────────────────────────────

interface ISwap {
  level: number;
  from: ISheetTechnique;
  to: ISheetTechnique;
}

/**
 * The state without the effects of a sealed level, ready to be sealed again. A
 * later retraining may have replaced a technique learned there: it is rewound
 * first, so the undo finds the original, and `replay` puts it back over what the
 * edit sealed. Where the edit changed that slot, the edit wins and the later
 * lock forgets its replacement.
 */
export function openSealedLevel(
  kit: IClassKit,
  state: IKitState,
  lock: ILevelLock
) {
  const techniques = [...(state.picks.techniques ?? [])];
  const swaps: ISwap[] = [];
  const later = state.locks
    .filter((l) => l.status === 'sealed' && l.level > lock.level && l.undo.kit)
    .sort((a, b) => b.level - a.level);
  for (const { level, undo } of later) {
    const added = [...undo.kit!.added];
    for (const old of undo.kit!.removed) {
      const i = added.findIndex((t) => t.slotLevel === old.slotLevel);
      if (i < 0) continue;
      const [to] = added.splice(i, 1);
      const at = techniques.findIndex((t) => sameTechnique(t, to));
      if (at < 0) continue;
      techniques[at] = old;
      swaps.unshift({ level, from: old, to });
    }
  }
  const undone = undoKitLock(
    kit,
    { ...state, picks: { ...state.picks, techniques } },
    lock,
    true
  );

  const replay = (
    sealed: IKitState,
    edited: IKitUndo | undefined
  ): Pick<IKitState, 'picks' | 'locks'> => {
    const picks = [...(sealed.picks.techniques ?? [])];
    let locks = sealed.locks;
    const fresh = [...(edited?.added ?? [])];
    for (const { level, from, to } of swaps) {
      const at = picks.findIndex((t) => sameTechnique(t, from));
      if (at >= 0) {
        picks[at] = to;
        continue;
      }
      const i = fresh.findIndex((t) => t.slotLevel === from.slotLevel);
      const winner = i < 0 ? undefined : fresh.splice(i, 1)[0];
      locks = locks.map((l) =>
        l.level === level ? forgetSwap(l, from, to, winner) : l
      );
    }
    // Another archetype (or none) may not give the general slots held so far.
    const lost =
      sealed.archetypeSlug === state.archetypeSlug
        ? []
        : surplusGeneral(kit, picks, sealed.archetypeSlug);
    return {
      picks: {
        ...sealed.picks,
        techniques: picks.filter((t) => !lost.includes(t)),
      },
      locks: lost.length ? locks.map((l) => forgetPicks(l, lost)) : locks,
    };
  };
  return { undone, replay };
}

/** The general-slot picks beyond what the archetype gives. */
function surplusGeneral(
  kit: IClassKit,
  techniques: readonly ISheetTechnique[],
  archetypeSlug: string | null
): ISheetTechnique[] {
  const room = slotLevels(kit, MAX_LEVEL, archetypeSlug ?? undefined);
  return techniques.filter((t) => {
    if (!isGeneralSlot(kit, t.slotLevel)) return false;
    const i = room.indexOf(t.slotLevel);
    if (i < 0) return true;
    room.splice(i, 1);
    return false;
  });
}

/** A lock no longer lists, nor replays, the picks an edit took off the sheet. */
function forgetPicks(
  lock: ILevelLock,
  gone: readonly ISheetTechnique[]
): ILevelLock {
  const undo = lock.undo.kit;
  if (!undo) return lock;
  const kept = (pick: TRetrainPick) =>
    !gone.some((g) => g.slotLevel === pick.slotLevel && samePower(g, pick));
  const stored = lock.choices.kit;
  return {
    ...lock,
    choices: stored?.techniques
      ? {
          ...lock.choices,
          kit: { ...stored, techniques: stored.techniques.filter(kept) },
        }
      : lock.choices,
    undo: {
      ...lock.undo,
      kit: { ...undo, added: without(undo.added, gone, sameTechnique).left },
    },
  };
}

function forgetSwap(
  lock: ILevelLock,
  from: ISheetTechnique,
  to: ISheetTechnique,
  winner: ISheetTechnique | undefined
): ILevelLock {
  const undo = lock.undo.kit!;
  const stored = lock.choices.kit;
  const retrain = stored?.retrain?.flatMap((pick) =>
    pick.slotLevel === to.slotLevel && samePower(pick, to)
      ? winner
        ? [technique(winner)]
        : []
      : [pick]
  );
  return {
    ...lock,
    choices:
      stored && retrain
        ? { ...lock.choices, kit: { ...stored, retrain } }
        : lock.choices,
    undo: {
      ...lock.undo,
      kit: {
        ...undo,
        added: without(undo.added, [to], sameTechnique).left,
        removed: without(undo.removed, [from], sameTechnique).left,
      },
    },
  };
}

// ── Seal ─────────────────────────────────────────────────

export interface IKitRoll {
  rollId: string;
  result: number;
  die: number;
  at: string;
}

export interface IKitSealContext {
  /** Already with the weapon families of the catalog. */
  kit: IClassKit;
  race: IKitRace;
  level: number;
  visible: IVisibleIds;
  talentOptions: IPlanTalent[];
  rolls: Partial<Record<TPool, IKitRoll>>;
  isStaff: boolean;
  /** Staff editing a sealed level: a stored roll no longer binds. */
  isEdit?: boolean;
  /** Picks of the lock being edited, which pass as they are. */
  held?: TRetrainPick[];
  /** Mana mode of the lock being edited, kept when the edit sends none. */
  heldMana?: TRollMode;
}

export interface IKitSealed {
  state: IKitState;
  lock: Pick<
    ILevelLock,
    | 'level'
    | 'status'
    | 'choices'
    | 'summary'
    | 'hp'
    | 'energy'
    | 'mana'
    | 'undo'
  >;
  novelties: {
    key: string;
    section: 'status' | 'talentos' | 'habilidades';
    label: string;
  }[];
}

function checkUniversal(
  ctx: IKitSealContext,
  state: IKitState,
  input: IKitSealChoices
) {
  const row = ctx.kit.progression.find((r) => r.level === ctx.level);
  const points = input.attributes ?? {};
  const keys = input.talentKeys ?? [];
  const options = keys.map((key) => {
    const option = ctx.talentOptions.find((t) => t.key === key);
    if (!option) throw new KitRuleError('Talento inválido.');
    return option;
  });
  if (ctx.isStaff) return options;

  const sum = Object.values(points).reduce((a, b) => a + b, 0);
  const due = row?.abilityScorePoints ?? 0;
  if (sum !== due) {
    throw new KitRuleError(
      due
        ? `Distribua exatamente ${due} pontos de atributo.`
        : 'Este nível não dá pontos de atributo.'
    );
  }
  for (const [key, value] of Object.entries(points)) {
    const stat = state.stats[key];
    if (value > 2) throw new KitRuleError('Pontos inválidos.');
    if (Number(stat?.total ?? stat?.base ?? 10) + value > ATTRIBUTE_CAP) {
      throw new KitRuleError(`O teto de atributo é ${ATTRIBUTE_CAP}.`);
    }
  }
  // Never stuck: with nothing left to take, the slot stays empty.
  const open = ctx.talentOptions.filter((t) => t.ok).length;
  const want = Math.min(row?.generalTalents ?? 0, open);
  if (options.length !== want) {
    throw new KitRuleError(`Escolha ${want} talento(s).`);
  }
  if (options.some((t) => !t.ok)) {
    throw new KitRuleError('Talento com requisito pendente.');
  }
  if (options.some((t, i) => !t.stackable && keys.indexOf(t.key) !== i)) {
    throw new KitRuleError('Talento repetido.');
  }
  return options;
}

/**
 * The Mana record of a level. The first eligible level takes the whole die; the
 * ones after it, a roll or the half. A stored roll is recorded even without a
 * Mana archetype, so that taking one later cannot trade it for the half.
 */
function manaOfSeal(
  ctx: IKitSealContext,
  next: IKitState,
  input: IKitSealChoices
): ILevelLock['mana'] {
  const { kit, level } = ctx;
  const rule = manaRuleOf(kit, next.archetypeSlug);
  const roll = ctx.rolls.mana;
  const rolled = (attribute: AttributeKey) => ({
    mode: 'roll' as const,
    base: roll!.result,
    die: roll!.die,
    levelGain: hpGainOf(roll!.result, attrModOf(next.stats, attribute)),
    rollId: roll!.rollId,
    rolledAt: roll!.at,
  });
  if (!rule) {
    const any = kit.archetypes
      .map((a) => manaRuleOf(kit, a.id))
      .find((r) => !!r);
    return roll && any ? rolled(any.attribute) : undefined;
  }
  if (level < rule.fromLevel) return undefined;
  const half = Math.floor(rule.die / 2);
  const fixed = (base: number) => ({
    mode: 'fixed' as const,
    base,
    levelGain: hpGainOf(base, attrModOf(next.stats, rule.attribute)),
  });
  if (level === rule.fromLevel) return fixed(rule.die);
  const mode =
    input.mana?.mode ??
    (ctx.isEdit ? (ctx.heldMana ?? (roll ? 'roll' : 'fixed')) : undefined);
  if (!mode) throw new KitRuleError('Mana: escolha entre metade e rolagem.');
  if (mode === 'roll') {
    if (!roll) throw new KitRuleError('Mana: role o dado antes.');
    return rolled(rule.attribute);
  }
  if (!ctx.isEdit && roll) {
    throw new KitRuleError(
      'Mana: o dado deste nível já foi rolado, o resultado é definitivo.'
    );
  }
  return fixed(half);
}

/**
 * Applies the choices of `ctx.level` on `state`. The pools come out unmoved:
 * the caller rebalances them against the state it started from.
 */
export function sealKitLevel(
  ctx: IKitSealContext,
  state: IKitState,
  raw: unknown
): IKitSealed {
  const { kit, level, isStaff } = ctx;
  const row = kit.progression.find((r) => r.level === level);
  if (!row) throw new KitRuleError(`A classe não tem o nível ${level}.`);
  const input = parseKitChoices(raw);

  const before = kitSheetOf(kit, state, ctx.race, level);
  const sheet = applyPicks(
    kit,
    before,
    { ...input, held: ctx.held },
    ctx.visible,
    isStaff
  );
  if (!isStaff) {
    const open = sheetPendings(kit, sheet).filter((p) => p.blocking);
    if (open.length) {
      throw new KitRuleError(open.map((p) => p.message).join(' '));
    }
  }
  const talents = checkUniversal(ctx, state, input);

  const points = input.attributes ?? {};
  const stats = Object.keys(points).length
    ? (addAttributePoints(state.stats, points) as unknown as IKitState['stats'])
    : state.stats;

  const next: IKitState = {
    ...state,
    stats,
    archetypeSlug: sheet.archetype?.id ?? state.archetypeSlug,
    picks: picksOf(sheet),
    talents: [
      ...state.talents,
      ...talents.map((t) => ({ key: t.key, level, name: t.name })),
    ],
  };
  if (row.proficiencyBonus !== undefined) {
    if (state.proficiencyBonus !== undefined) {
      next.skills = shiftSkills(
        state.skills,
        state.proficiencyBonus,
        row.proficiencyBonus
      );
    }
    next.proficiencyBonus = row.proficiencyBonus;
  }

  const conMod = conModOf(stats);
  const pool = (name: TPool, label: string, mode: TRollMode | undefined) => {
    const die = poolDieAt(kit, name, level, next.archetypeSlug);
    if (!die) return null;
    if (!mode) {
      throw new KitRuleError(`${label}: escolha entre metade e rolagem.`);
    }
    const roll = ctx.rolls[name];
    // A Chi roll binds on any die: the archetype changes it, and the result is
    // converted. An HP die differs if the class or the archetype changed it: a
    // sealed level being edited keeps what it rolled on the class die.
    const raised =
      name === 'hp' &&
      !!ctx.isEdit &&
      die !== poolDie(kit, 'hp') &&
      roll?.die === poolDie(kit, 'hp');
    const binds = !!roll && (name === 'energy' || roll.die === die || raised);
    if (mode === 'roll') {
      if (!roll) throw new KitRuleError(`${label}: role o dado antes.`);
      if (!binds) {
        throw new KitRuleError(
          `${label}: a rolagem gravada é de um d${roll.die}; use a metade.`
        );
      }
    } else if (!ctx.isEdit && binds) {
      throw new KitRuleError(
        `${label}: o dado deste nível já foi rolado, o resultado é definitivo.`
      );
    }
    const base = mode === 'roll' ? roll!.result : Math.floor(die / 2);
    const used = mode === 'roll' ? roll!.die : die;
    const attribute =
      name === 'energy' ? chiAttributeAt(kit, next, level) : 'con';
    return {
      mode,
      base,
      ...(name === 'energy' && used !== poolDie(kit, name)
        ? { die: used }
        : {}),
      ...(attribute === 'con' ? {} : { attribute }),
      levelGain: hpGainOf(base, attrModOf(stats, attribute)),
      ...(mode === 'roll' ? { rollId: roll!.rollId, rolledAt: roll!.at } : {}),
    };
  };
  if (!poolDie(kit, 'hp')) {
    throw new KitRuleError('A classe não tem dado de vida.');
  }
  const hp = pool('hp', 'Vida', input.hp.mode)!;
  const energy = pool('energy', 'Chi', input.energy?.mode);
  const mana = manaOfSeal(ctx, next, input);

  // Names only: options and free text stay in the raw picks, and a hidden
  // piece is not named (the summary is public).
  const undo = undoOf(before, sheet);
  const names: string[] = [];
  const novelties: IKitSealed['novelties'] = [];
  const novel = (
    key: string,
    section: IKitSealed['novelties'][number]['section'],
    label: string
  ) => {
    names.push(label);
    novelties.push({ key, section, label });
  };
  const chosen = kit.archetypes.find((a) => a.id === undo.archetype?.id);
  if (chosen && ctx.visible.archetypes.has(chosen.id)) {
    novel(`arch:${chosen.id}`, 'habilidades', chosen.name);
  }
  for (const pick of undo.added) {
    const power = kit.powers.find((p) => p.id === pick.powerId);
    if (power && ctx.visible.powers.has(power.id)) {
      novel(`tec:${power.id}`, 'habilidades', power.name);
    }
  }
  for (const t of talents) novel(`tal:${t.key}`, 'talentos', t.name);
  if (Object.keys(points).length) {
    names.push(
      Object.entries(points)
        .map(([k, v]) => `${ATTRIBUTE_LABELS[k as AttributeKey][0]} +${v}`)
        .join(', ')
    );
    novelties.push({ key: 'attr', section: 'status', label: 'atributos' });
  }
  novelties.push({ key: 'hp', section: 'status', label: 'vida' });
  if (energy) novelties.push({ key: 'chi', section: 'status', label: 'Chi' });
  if (mana && manaRuleOf(kit, next.archetypeSlug)) {
    novelties.push({ key: 'mana', section: 'status', label: 'Mana' });
  }
  novelties.push({ key: 'lvl', section: 'status', label: `nível ${level}` });

  const lock: IKitSealed['lock'] = {
    level,
    status: 'sealed',
    choices: {
      features: [],
      archetypeFeatures: [],
      classTalentKeys: [],
      spellIds: [],
      hp: { mode: hp.mode },
      kit: input,
    },
    summary: names.join(', '),
    hp: {
      mode: hp.mode,
      // Filled by the caller, once the pools are rebalanced.
      gain: 0,
      base: hp.base,
      conMod,
      ...(hp.rollId ? { rollId: hp.rollId, rolledAt: hp.rolledAt } : {}),
    },
    ...(energy ? { energy } : {}),
    ...(mana ? { mana } : {}),
    undo: {
      proficiencyBefore: state.proficiencyBonus,
      talentKeys: talents.map((t) => t.key),
      attributePoints: points,
      spellIds: [],
      archetypeFeatures: [],
      kit: undo,
    },
  };
  return { state: next, lock, novelties };
}

// ── Late archetype ───────────────────────────────────────

/**
 * The archetype taken after its level was sealed, with the optional retraining
 * and every choice it asks for. It amends the lock of the current level, so
 * reopening that level undoes it too.
 */
export function takeLateArchetype(
  kit: IClassKit,
  state: IKitState,
  race: IKitRace,
  visible: IVisibleIds,
  raw: unknown
): IKitState {
  const body = isRecord(raw) ? raw : {};
  const archetypeId = body.archetypeId;
  if (typeof archetypeId !== 'string' || !archetypeId) {
    throw new KitRuleError('Escolha o arquétipo.');
  }
  const input = {
    archetypeId,
    ...(body.retrain !== undefined && body.retrain !== null
      ? { retrain: list(body.retrain, 'Retreinamento').map(technique) }
      : {}),
    choices: list(body.choices, 'Escolhas').map(choice),
  };
  const before = kitSheetOf(kit, state, race);
  const sheet = applyPicks(kit, before, input, visible, false);
  const due = sheetPendings(kit, sheet).filter(
    (p) =>
      p.kind === 'choice' &&
      kit.choiceSets.find((s) => s.id === p.setId)?.archetypeId === archetypeId
  );
  if (due.length) {
    throw new KitRuleError(due.map((p) => p.message).join(' '));
  }

  const undo = undoOf(before, sheet);
  const taken: IKitState = {
    ...state,
    archetypeSlug: archetypeId,
    picks: picksOf(sheet),
    locks: state.locks.map((lock) => {
      if (lock.level !== state.level || lock.status !== 'sealed') return lock;
      const stored = lock.choices.kit ?? { hp: { mode: 'fixed' as const } };
      // The retraining covers what this seal learned: each slot is stored once,
      // as a new pick of the level or as a retrained one, so a replay is exact.
      const rest = [...(input.retrain ?? [])];
      const learned = input.retrain
        ? (stored.techniques ?? []).flatMap((pick) => {
            const at = inSlot(rest, pick);
            return at < 0 ? [] : rest.splice(at, 1);
          })
        : undefined;
      return {
        ...lock,
        choices: {
          ...lock.choices,
          kit: {
            ...stored,
            ...input,
            ...(learned ? { techniques: learned, retrain: rest } : {}),
            choices: [...(stored.choices ?? []), ...input.choices],
          },
        },
        undo: {
          ...lock.undo,
          kit: lock.undo.kit ? mergeUndo(lock.undo.kit, undo) : undo,
        },
      };
    }),
  };
  // An archetype with its own HP or Chi die raises the levels already concluded,
  // and one with Mana gives the reserve for them.
  return shiftManaMax(
    kit,
    state,
    shiftEnergyMax(kit, state, shiftHpMax(kit, state, taken))
  );
}

/** How many attribute points and general talents one level gives. */
export const gainsAt = (kit: IClassKit, level: number) => {
  const now = universalGains(kit, level);
  const before = level > 1 ? universalGains(kit, level - 1) : null;
  return {
    abilityScorePoints:
      now.abilityScorePoints - (before?.abilityScorePoints ?? 0),
    generalTalents: now.generalTalents - (before?.generalTalents ?? 0),
  };
};
