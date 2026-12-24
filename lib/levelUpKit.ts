/**
 * Level-up of a class 2.0 as pure state changes: seal, undo, late archetype and
 * the die pools. No database; `services/levelUpKit.service.ts` reads and writes.
 */

import type { IClassKit } from '../db/classDrafts/classKit.d';
import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import type { IClassPicks } from '../db/players/player.d';
import {
  chooseArchetype,
  isTechnique,
  maxHp,
  hitDieSides,
  applyConChange,
  pickChoice,
  pickTechnique,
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
  proficiencyBonus?: number;
  skills: Record<string, unknown>[];
  locks: ILevelLock[];
}

export interface IKitRace {
  slug?: string;
  choice?: ICitizenRaceChoice;
}

export const kitSheetOf = (
  kit: IClassKit,
  state: IKitState,
  race: IKitRace,
  level: number = state.level
): IClassSheet =>
  toClassSheet(
    kit,
    {
      level,
      raceChoice: race.choice,
      archetype: state.archetypeSlug ? { slug: state.archetypeSlug } : null,
      classPicks: state.picks,
    },
    race.slug
  );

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
  const archetype = isRecord(player.archetype) ? player.archetype : null;
  const proficiencies = isRecord(player.proficiencies)
    ? player.proficiencies
    : {};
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
    ...(typeof player.proficiencyBonus === 'number'
      ? { proficiencyBonus: player.proficiencyBonus }
      : {}),
    skills: asArray<Record<string, unknown>>(proficiencies.skills),
    locks: asArray<ILevelLock>(player.levelLocks),
  };
}

// ── Die pools ────────────────────────────────────────────

export type TPool = 'hp' | 'energy';

/** Die of a pool of the class; `null` when the class has no such pool. */
export function poolDie(kit: IClassKit, pool: TPool): number | null {
  if (pool === 'hp') return hitDieSides(kit.hitDie);
  // Only Chi has a confirmed rule (CON); no other energy is rolled.
  return /chi/i.test(`${kit.energyDie ?? ''} ${kit.resourceLabel ?? ''}`)
    ? hitDieSides(kit.energyDie)
    : null;
}

export const conModOf = (stats: IKitState['stats']) =>
  modifierOf(Number(stats.con?.total ?? stats.con?.base ?? 10));

/** Die results of levels 2 up to the state's; `null` = half or unknown. */
function rollsOf(state: IKitState, pool: TPool, die: number) {
  return Array.from({ length: Math.max(0, state.level - 1) }, (_, i) => {
    const lock = state.locks.find(
      (l) => l.level === i + 2 && l.status === 'sealed'
    );
    const record = lock?.[pool];
    const base = Number(record?.base);
    return record?.mode === 'roll' && base >= 1 && base <= die ? base : null;
  });
}

const theoretical = (state: IKitState, pool: TPool, die: number) =>
  maxHp(die, rollsOf(state, pool, die), conModOf(state.stats));

const levelGainOf = (state: IKitState, level: number) =>
  state.locks.find((l) => l.level === level && l.status === 'sealed')?.energy
    ?.levelGain ?? 0;

/**
 * A permanent CON change outside a level (staff edit): the maximums move at once
 * and spent points are not recovered. Only the pools the sheet has are returned;
 * a missing one is computed whole by the next seal.
 */
export function conEditPools(
  kit: IClassKit,
  state: IKitState,
  stats: IKitState['stats']
): Pick<IKitState, 'hp' | 'chi'> {
  const oldMod = conModOf(state.stats);
  const newMod = conModOf(stats);
  const out: Pick<IKitState, 'hp' | 'chi'> = {};
  if (oldMod === newMod) return out;
  const hpDie = poolDie(kit, 'hp');
  if (hpDie && state.hp) {
    out.hp = applyConChange(
      { current: state.hp, max: state.hp },
      hpDie,
      rollsOf(state, 'hp', hpDie),
      oldMod,
      newMod
    ).max;
  }
  const die = poolDie(kit, 'energy');
  if (die && state.chi?.max) {
    out.chi = applyConChange(
      state.chi,
      die,
      rollsOf(state, 'energy', die),
      oldMod,
      newMod
    );
  }
  return out;
}

/**
 * Chi already spent that a reopening cannot take from the current points, since
 * they never go below zero. The next seal of the level takes it.
 */
export const chiDebtOf = (state: IKitState, level: number) =>
  state.chi ? Math.max(0, levelGainOf(state, level) - state.chi.current) : 0;

/**
 * Moves HP and Chi from what `before` gives to what `after` gives, which makes a
 * CON change retroactive and keeps a manual staff adjustment. Current Chi only
 * follows the die of the level sealed or undone: spent points stay spent.
 * `level` is the level being sealed, edited or undone.
 */
export function rebalancePools(
  kit: IClassKit,
  before: IKitState,
  after: IKitState,
  level: number
): IKitState {
  const next = { ...after };
  const hpDie = poolDie(kit, 'hp');
  if (hpDie) {
    next.hp = before.hp
      ? Math.max(
          0,
          before.hp +
            theoretical(after, 'hp', hpDie) -
            theoretical(before, 'hp', hpDie)
        )
      : theoretical(after, 'hp', hpDie);
  }
  const die = poolDie(kit, 'energy');
  if (die) {
    const known = before.chi?.max ? before.chi : null;
    const max = known
      ? Math.max(
          0,
          known.max +
            theoretical(after, 'energy', die) -
            theoretical(before, 'energy', die)
        )
      : theoretical(after, 'energy', die);
    // The debt of a reopening holds while nothing restored the empty pool.
    const debt =
      known?.current === 0
        ? (before.locks.find(
            (l) => l.level === level && l.status === 'reopened'
          )?.reopened?.chiDebt ?? 0)
        : 0;
    const current = known
      ? known.current -
        levelGainOf(before, level) +
        levelGainOf(after, level) -
        debt
      : max;
    next.chi = { max, current: Math.min(max, Math.max(0, current)) };
  }
  return next;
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
  sealed: readonly TRetrainPick[] = []
): ISheetTechnique[] {
  const slots = slotLevels(kit, MAX_LEVEL);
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
      const chosen = unwrap(
        chooseArchetype(kit, seen, archetypeId, retrain ? { retrain } : {})
      );
      next = { ...chosen, techniques: [...chosen.techniques, ...hidden] };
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
                input.held
              ),
            }
          : {}),
      };
    }
  }
  for (const item of input.choices ?? []) {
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
            input.held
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
 */
export function undoKitLock(
  kit: IClassKit,
  state: IKitState,
  lock: ILevelLock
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
  const slots = slotLevels(kit, lock.level);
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
    lock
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
    return { picks: { ...sealed.picks, techniques: picks }, locks };
  };
  return { undone, replay };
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
}

export interface IKitSealed {
  state: IKitState;
  lock: Pick<
    ILevelLock,
    'level' | 'status' | 'choices' | 'summary' | 'hp' | 'energy' | 'undo'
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
 * Applies the choices of `ctx.level` on `state`. HP and Chi come out unmoved:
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
    const die = poolDie(kit, name);
    if (!die) return null;
    if (!mode) {
      throw new KitRuleError(`${label}: escolha entre metade e rolagem.`);
    }
    const roll = ctx.rolls[name];
    if (mode === 'roll') {
      if (!roll) throw new KitRuleError(`${label}: role o dado antes.`);
      if (roll.die !== die) {
        throw new KitRuleError(
          `${label}: a rolagem gravada é de um d${roll.die}; use a metade.`
        );
      }
    } else if (!ctx.isEdit && roll && roll.die === die) {
      throw new KitRuleError(
        `${label}: o dado deste nível já foi rolado, o resultado é definitivo.`
      );
    }
    const base = mode === 'roll' ? roll!.result : Math.floor(die / 2);
    return {
      mode,
      base,
      levelGain: hpGainOf(base, conMod),
      ...(mode === 'roll' ? { rollId: roll!.rollId, rolledAt: roll!.at } : {}),
    };
  };
  if (!poolDie(kit, 'hp')) {
    throw new KitRuleError('A classe não tem dado de vida.');
  }
  const hp = pool('hp', 'Vida', input.hp.mode)!;
  const energy = pool('energy', 'Chi', input.energy?.mode);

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
  return {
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
