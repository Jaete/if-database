/**
 * What the class 2.0 screens recompute while choices are still a draft: the
 * server judges each technique against the stored sheet, so "already taken"
 * depends on what the draft holds. The server judges everything again on save.
 */

import type {
  IKitLevelPlan,
  IKitPicksView,
  IKitPlanChoice,
  IKitPlanPool,
  IKitTechniqueState,
  TRollMode,
} from './levelUp';
import type { AttributeKey } from './stats';
import {
  NONE_KNOWN_BEGINNER,
  NONE_KNOWN_GENERAL,
  NONE_MASTERED,
} from './classRules/options';
import type { IOptionState } from './classRules/types';
import type { IClassViewPower } from './classView/types';

export interface IDraftPick {
  powerId: string;
  option?: string;
}

export interface ISlotPick extends IDraftPick {
  slotLevel: number;
}

/** Reasons of `lib/classRules` that depend on what the sheet holds. */
const TAKEN = 'Já escolhida em outra vaga.';
const OPTION_TAKEN = 'Já escolhida.';
/** Said of a technique when every one of its options is locked. */
const NO_OPTION_LEFT = [
  NONE_MASTERED,
  'Todas as opções já foram escolhidas.',
  NONE_KNOWN_BEGINNER,
  NONE_KNOWN_GENERAL,
];

export interface IJudged {
  reasons: string[];
  options?: IOptionState[];
}

/**
 * `others`: the picks of every other slot in the draft. `freed`: stored picks
 * the draft no longer holds. `chosen`: the level choices of the draft, by set.
 */
export function judgeTechnique(
  state: IKitTechniqueState,
  power: IClassViewPower,
  others: readonly ISlotPick[],
  freed: readonly IDraftPick[] = [],
  chosen: Readonly<Record<string, string[]>> = {}
): IJudged {
  let reasons = state.reasons.filter((r) => r !== TAKEN);
  if (!power.repeatable && others.some((o) => o.powerId === power.id)) {
    reasons.push(TAKEN);
  }
  const set = state.optionSet;
  const marked = (set && chosen[set.id]) || [];
  const options = state.options?.map((option): IOptionState => {
    const used = others.find(
      (o) => o.powerId === power.id && o.option === option.id
    );
    if (used) {
      return {
        ...option,
        locked: true,
        reason: `Já usada na vaga do nível ${used.slotLevel}.`,
      };
    }
    if (set && marked.includes(option.id)) {
      return {
        ...option,
        locked: true,
        reason: `Já escolhida em ${set.name}.`,
      };
    }
    if (option.unlockedBy && chosen[option.unlockedBy]?.includes(option.id)) {
      return { ...option, locked: false, reason: undefined };
    }
    const wasFreed =
      option.reason === OPTION_TAKEN &&
      freed.some((f) => f.powerId === power.id && f.option === option.id);
    return wasFreed ? { ...option, locked: false, reason: undefined } : option;
  });
  // An option the draft gave back makes the technique usable again.
  if (options?.some((o) => !o.locked)) {
    reasons = reasons.filter((r) => !NO_OPTION_LEFT.includes(r));
  } else if (marked.length && options?.length && !reasons.length) {
    reasons.push(NO_OPTION_LEFT[1]);
  }
  return { reasons, ...(options ? { options } : {}) };
}

/**
 * A level choice with the options the draft already spent in a technique of the
 * same set locked. One the choice itself holds stays free, to be undone.
 */
export function judgeChoice(
  choice: IKitPlanChoice,
  techniques: IKitPicksView['techniques'],
  picks: readonly IDraftPick[],
  values: Readonly<Record<string, string[]>>
): IKitPlanChoice {
  const states = Object.values(techniques.bySlot).flat();
  const spent = new Map<string, string>();
  for (const pick of picks) {
    const from = states.find((s) => s.powerId === pick.powerId)?.optionSet;
    if (from?.id !== choice.setId || !pick.option) continue;
    const name = techniques.powers.find((p) => p.id === pick.powerId)?.name;
    spent.set(pick.option, name ?? pick.powerId);
  }
  if (!spent.size) return choice;
  return {
    ...choice,
    options: choice.options.map((o) =>
      !o.locked && spent.has(o.id) && !values[choice.setId]?.includes(o.id)
        ? { ...o, locked: true, reason: `Já escolhida em ${spent.get(o.id)}.` }
        : o
    ),
  };
}

/**
 * The options of a set within another, as the parent on screen offers them.
 * The staff also sees the others, locked. A no-op for any other choice.
 */
export function narrowChoice(
  choice: IKitPlanChoice,
  values: Readonly<Record<string, string[] | undefined>>,
  staff?: boolean
): IKitPlanChoice {
  const { within } = choice;
  if (!within) return choice;
  const parent = values[within.setId]?.at(-1) ?? within.held;
  if (!parent) return { ...choice, options: [], waiting: within.name };
  const options = choice.options.flatMap((option): IOptionState[] => {
    const { outside, ...rest } = option;
    const base: IOptionState = outside
      ? { id: rest.id, name: rest.name, locked: false, of: rest.of }
      : rest;
    if (!option.of || option.of.includes(parent)) return [base];
    const name = within.names[parent] ?? parent;
    return staff
      ? [
          {
            ...base,
            locked: true,
            reason: `Não é oferecido por ${name}.`,
            outside: true,
          },
        ]
      : [];
  });
  const free = options.filter(
    (o) => !o.outside && !choice.chosen.includes(o.id)
  ).length;
  return {
    ...choice,
    options,
    missing: Math.min(choice.missing, free),
    waiting: undefined,
  };
}

export interface IDroppedPick {
  id: string;
  name: string;
}

/**
 * The staff draft after another parent (the Order) is taken: what the sets
 * within it and their techniques held, and the new one does not offer, leaves.
 * A pick made afterwards, outside the list, is not judged here.
 */
export function dropUnoffered<
  C extends { setId: string; optionId: string },
  T extends ISlotPick,
>(
  parentSetId: string,
  parent: string | undefined,
  sets: readonly IKitPlanChoice[],
  bySlot: IKitPicksView['techniques']['bySlot'],
  picks: { choices: readonly C[]; techniques: readonly T[] }
): { choices: C[]; techniques: T[]; dropped: IDroppedPick[] } {
  const children = sets.filter((s) => s.within?.setId === parentSetId);
  const dropped: IDroppedPick[] = [];
  const stays = (option: IOptionState | undefined) => {
    if (!option?.of || (parent && option.of.includes(parent))) return true;
    dropped.push({ id: option.id, name: option.name.split(' / ')[0] });
    return false;
  };
  if (!children.length) {
    return {
      choices: [...picks.choices],
      techniques: [...picks.techniques],
      dropped,
    };
  }
  const choices = picks.choices.filter((c) =>
    stays(
      children
        .find((s) => s.setId === c.setId)
        ?.options.find((o) => o.id === c.optionId)
    )
  );
  const techniques = picks.techniques.filter((t) =>
    stays(
      bySlot[t.slotLevel]
        ?.find((s) => s.powerId === t.powerId)
        ?.options?.find((o) => o.id === t.option)
    )
  );
  return { choices, techniques, dropped };
}

/** Nothing to ask: the parent chosen offers no option of it. */
export const isIdleChoice = (choice: IKitPlanChoice) =>
  !!choice.within && !choice.waiting && !choice.missing;

/** A pick is whole once the option its technique asks for is there. */
export const isWholePick = (
  pick: IDraftPick | null | undefined,
  state: IKitTechniqueState | undefined
): boolean =>
  !!pick &&
  (!(state?.options?.length || state?.freeText) || !!pick.option?.trim());

// ── Draft of a level ─────────────────────────────────────

export interface IKitDraft {
  archetypeId: string | null;
  defer: boolean;
  /** Retraining swaps, by index in the techniques the sheet holds. */
  swaps: Record<number, IDraftPick>;
  /** New picks, by index in `openSlots`. */
  picks: Record<number, IDraftPick>;
  choices: Record<string, string[]>;
  points: Partial<Record<AttributeKey, number>>;
  talents: string[];
  hp: TRollMode | null;
  energy: TRollMode | null;
  mana: TRollMode | null;
  /** Staff edit: why a locked option was used. */
  reason: string;
  /** What `picks` and `swaps` are positions of. */
  slots: string;
  /** The sealed level an edit started from. */
  from: string;
}

const slotsOf = ({ techniques }: IKitLevelPlan) =>
  JSON.stringify([
    techniques.openSlots,
    techniques.current.map((t) => [t.slotLevel, t.powerId, t.option ?? '']),
  ]);

const fromOf = (plan: IKitLevelPlan, editing: boolean) =>
  editing
    ? JSON.stringify([plan.sealed?.sealedAt, plan.sealed?.editedBy?.at])
    : '';

/** The swaps a stored retraining list makes over the techniques held. */
function swapsOf(
  current: readonly ISlotPick[],
  retrain: readonly ISlotPick[]
): Record<number, IDraftPick> {
  const left = [...retrain];
  const take = (match: (t: ISlotPick) => boolean) => {
    const at = left.findIndex(match);
    return at < 0 ? undefined : left.splice(at, 1)[0];
  };
  // What stayed is claimed first: it is no swap.
  const stayed = current.map((old) =>
    take(
      (t) =>
        t.slotLevel === old.slotLevel &&
        t.powerId === old.powerId &&
        (t.option ?? '') === (old.option ?? '')
    )
  );
  const swaps: Record<number, IDraftPick> = {};
  current.forEach((old, i) => {
    if (stayed[i]) return;
    const next = take((t) => t.slotLevel === old.slotLevel);
    if (next) swaps[i] = { powerId: next.powerId, option: next.option };
  });
  return swaps;
}

/** A sealed level being edited starts from what was sealed. */
export function initialDraft(plan: IKitLevelPlan, editing: boolean): IKitDraft {
  const stored = editing ? plan.sealed?.choices.kit : undefined;
  const choices: Record<string, string[]> = {};
  for (const { setId, optionId } of stored?.choices ?? []) {
    choices[setId] = [...(choices[setId] ?? []), optionId];
  }
  const picks: Record<number, IDraftPick> = {};
  const left = [...(stored?.techniques ?? [])];
  plan.techniques.openSlots.forEach((slot, i) => {
    const at = left.findIndex((t) => t.slotLevel === slot);
    if (at < 0) return;
    const [t] = left.splice(at, 1);
    picks[i] = { powerId: t.powerId, option: t.option };
  });
  return {
    archetypeId: stored?.archetypeId ?? null,
    // Past its level, the archetype is only offered again.
    defer: !stored?.archetypeId && !plan.autoFeatures.length,
    swaps: swapsOf(plan.techniques.current, stored?.retrain ?? []),
    picks,
    choices,
    points: stored?.attributes ?? {},
    talents: stored?.talentKeys ?? [],
    hp: stored?.hp.mode ?? (plan.hp.roll ? 'roll' : null),
    energy: stored?.energy?.mode ?? (plan.energy?.roll ? 'roll' : null),
    mana:
      stored?.mana?.mode ??
      (editing ? plan.sealed?.mana?.mode : undefined) ??
      (plan.mana?.roll ? 'roll' : null),
    reason: '',
    slots: slotsOf(plan),
    from: fromOf(plan, editing),
  };
}

/**
 * Drops from a kept draft what the plan no longer allows: the sheet may have
 * changed since. Only existence and position are judged; the server does the
 * rules.
 */
export function reconcileDraft(
  plan: IKitLevelPlan,
  draft: IKitDraft,
  editing: boolean
): IKitDraft {
  if (draft.from !== fromOf(plan, editing)) return initialDraft(plan, editing);
  const moved = draft.slots !== slotsOf(plan);
  const known = new Set(plan.techniques.powers.map((p) => p.id));
  // What the sealed level holds stays, even after it left the class.
  const sealed = editing ? plan.sealed?.choices.kit : undefined;
  const held = [...(sealed?.techniques ?? []), ...(sealed?.retrain ?? [])];
  const stays = (p: IDraftPick) =>
    known.has(p.powerId) ||
    held.some(
      (h) => h.powerId === p.powerId && (h.option ?? '') === (p.option ?? '')
    );
  const existing = (list: Record<number, IDraftPick>) =>
    moved
      ? {}
      : Object.fromEntries(Object.entries(list).filter(([, p]) => stays(p)));
  const chosen = plan.archetype?.options.find(
    (a) => a.id === draft.archetypeId && (editing || a.eligible)
  );
  const archetypeId = chosen?.id ?? null;
  const sets = [...plan.choices, ...(chosen?.choices ?? [])];
  const choices = Object.fromEntries(
    Object.entries(draft.choices).map(([setId, values]) => {
      const set = sets.find((c) => c.setId === setId);
      if (!set || set.freeText) return [setId, values];
      const open = set.options.filter(
        (o) => !set.chosen.includes(o.id) && (editing || !o.locked)
      );
      return [
        setId,
        values
          .filter((v) => open.some((o) => o.id === v))
          .slice(0, set.missing),
      ];
    })
  );
  const talents = plan.universal?.talentOptions ?? [];
  const mode = (value: TRollMode | null, pool: IKitPlanPool | null) => {
    if (value === 'roll' && !pool?.roll) return null;
    // A die already rolled binds the level, except for the staff.
    // A Chi roll binds on any die (it is converted); see `sealKitLevel`.
    const binds =
      !editing &&
      !!pool?.roll &&
      (pool === plan.energy ||
        pool === plan.mana ||
        pool.roll.die === pool.die);
    return value === 'fixed' && binds ? null : value;
  };
  return {
    ...draft,
    archetypeId,
    swaps: archetypeId && plan.archetype?.retrain ? existing(draft.swaps) : {},
    picks: existing(draft.picks),
    choices,
    points: plan.universal?.attributePoints ? draft.points : {},
    talents: draft.talents.filter((key) =>
      talents.some((t) => t.key === key && (editing || t.ok))
    ),
    hp: mode(draft.hp, plan.hp),
    energy: mode(draft.energy, plan.energy),
    mana: mode(draft.mana, plan.mana),
    slots: slotsOf(plan),
  };
}
