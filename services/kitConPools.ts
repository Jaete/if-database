import CharacterClassModel from '../db/classes/classes';
import type { IClassKit } from '../db/classes/classKit.d';
import {
  faithToStore,
  storedFaith,
  type IFaithSource,
} from '../lib/classRules/faith';
import { classEnergyAttribute } from '../lib/classRules/hp';
import type { IClassPicks } from '../db/players/player.d';
import {
  conEditPools,
  hasOpenLevel,
  kitStateOf,
  type IKitState,
} from '../lib/levelUpKit';

type Doc = Record<string, unknown>;

const isRecord = (v: unknown): v is Doc =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Whether the save carries a value of its own, not the stored one echoed. */
const typed = (sent: unknown, stored: unknown) =>
  sent !== undefined && sent !== null && Number(sent) !== Number(stored);

/** Removes the Mana reserve, unless the staff typed one in the same save. */
function dropMana(stored: Doc, data: Doc) {
  const before = isRecord(stored.mana) ? stored.mana : null;
  if (!before) return;
  const sent = isRecord(data.mana) ? data.mana : null;
  if (
    !sent ||
    (!typed(sent.max, before.max) && !typed(sent.current, before.current))
  ) {
    data.mana = null;
  }
}

const slugOf = (archetype: unknown) =>
  isRecord(archetype) && typeof archetype.slug === 'string' && archetype.slug
    ? archetype.slug
    : null;

/** A reserve that shows points: a zeroed pool counts as removed. */
const live = (pool: unknown): boolean => isRecord(pool) && Number(pool.max) > 0;

/** A current the staff wrote; the 0 a form puts on a missing pool is not. */
const typedCurrent = (sent: unknown, old: Doc | null): boolean =>
  isRecord(sent) &&
  typed(sent.current, old?.current) &&
  (!!old || Number(sent.current) > 0);

/**
 * What the reserves hold out of sight after a staff save. A removed reserve
 * moves all its points there, a reserve given back takes them (up to its
 * maximum) and a value the staff typed replaces them: points are never both on
 * the sheet and held, except as the overflow of an open level.
 */
function heldAfter(
  stored: Doc,
  typedIn: Doc,
  data: Doc,
  moved: IKitState['held'] | null | undefined
) {
  const state = kitStateOf(stored);
  const before = state.held;
  const held = { ...(moved === undefined ? before : moved) };
  for (const name of ['chi', 'mana'] as const) {
    if (!(name in data)) continue;
    const old = isRecord(stored[name]) ? stored[name] : null;
    const sent = data[name];
    const typedValue = typedIn[name];
    const was = before?.[name];
    if (!live(sent)) {
      let value = was;
      if (live(old)) value = (Number(old?.current) || 0) + (was ?? 0);
      else if (was !== undefined && typedCurrent(typedValue, old)) {
        value = Number((typedValue as Doc).current) || 0;
      } else value ??= Number(old?.current) || undefined;
      if (value === undefined) continue;
      held[name] = value;
      if (isRecord(sent) && Number(sent.current)) {
        data[name] = { ...sent, current: 0 };
      }
    } else if (typedCurrent(typedValue, old)) {
      delete held[name];
    } else if (
      !live(old) &&
      was !== undefined &&
      // Not already carried over by the archetype that gives the reserve.
      (moved === undefined || moved?.[name] === was)
    ) {
      const max = Number((sent as Doc).max);
      data[name] = {
        ...(sent as Doc),
        current: Math.max(0, Math.min(was, max)),
      };
      if (hasOpenLevel(state) && was > max) held[name] = was - max;
      else delete held[name];
    }
  }
  if (JSON.stringify(held) === JSON.stringify(before ?? {})) return;
  data.reserveHeld = Object.keys(held).length ? held : null;
}

/**
 * Staff edit of a class 2.0 sheet: a permanent attribute change moves the
 * maximum HP, Chi and Mana in the same save, and an archetype taken, swapped or
 * removed moves the maximum Chi and gives or removes Mana. Leaving the class
 * removes it too. A value the staff typed for them wins. Changes `data`, the
 * body about to be written; `stored` is the sheet as it is.
 */
export async function applyKitConPools(
  stored: Doc,
  data: Doc,
  picks?: IClassPicks | null
): Promise<void> {
  const typedIn = { chi: data.chi, mana: data.mana };
  const moved = await movePools(stored, data, picks);
  heldAfter(stored, typedIn, data, moved);
  clampToMax(stored, typedIn, data);
  await applyKitFaith(stored, data, picks);
  // The reserve belongs to the class left behind.
  if (
    stored.fragments &&
    'classId' in data &&
    String(data.classId ?? '') !== String(stored.classId ?? '')
  ) {
    data.fragments = null;
  }
}

function dropHeldFaith(stored: Doc, data: Doc) {
  const held = 'reserveHeld' in data ? data.reserveHeld : stored.reserveHeld;
  if (!isRecord(held) || !('faith' in held)) return;
  const rest = { ...held };
  delete rest.faith;
  data.reserveHeld = Object.keys(rest).length ? rest : null;
}

/**
 * Faith of a staff save: the points held never grow with the maximum and are
 * cut to a lower one, unless the staff typed them. A class change drops the old
 * pool. `full` is for a sheet still in creation, where nothing was spent.
 */
export async function applyKitFaith(
  stored: Doc,
  data: Doc,
  picks?: IClassPicks | null,
  { full = false } = {}
): Promise<void> {
  const classId = String(stored.classId ?? '');
  const nextId = 'classId' in data ? String(data.classId ?? '') : classId;
  const left = nextId !== classId;
  const touched = ['faith', 'playerStats', 'archetype'].some((k) => k in data);
  if (!left && !touched && picks === undefined) return;
  // The held points belonged to the old class's pool.
  if (left) dropHeldFaith(stored, data);

  const klass = /^[0-9a-f]{24}$/i.test(nextId)
    ? await CharacterClassModel.findById(nextId)
        .select('edition kit')
        .lean<{ edition?: number; kit?: IClassKit }>()
    : null;
  if (klass?.edition !== 2 || !klass.kit?.faith) {
    if (left && (stored.faith || data.faith)) data.faith = null;
    return;
  }

  const old = storedFaith(stored.faith);
  const sent = 'faith' in data ? storedFaith(data.faith) : old;
  const typedCurrent =
    !left && sent.current !== old.current ? sent.current : undefined;
  // A typed value replaces what a reopened level held.
  if (typedCurrent !== undefined) dropHeldFaith(stored, data);
  const after = {
    ...stored,
    ...data,
    ...(picks === undefined ? {} : { classPicks: picks }),
    faith: left ? {} : sent,
  } as IFaithSource;
  const faith = faithToStore(
    klass.kit,
    left || full ? null : (stored as IFaithSource),
    after,
    typedCurrent
  );
  if (
    'faith' in data ||
    left ||
    JSON.stringify(faith) !== JSON.stringify(old)
  ) {
    data.faith = faith;
  }
}

/** A lowered maximum cuts the current value, unless the staff typed one. */
function clampToMax(stored: Doc, typedIn: Doc, data: Doc) {
  for (const name of ['chi', 'mana'] as const) {
    const sent = data[name];
    if (!isRecord(sent) || !live(sent)) continue;
    const old = isRecord(stored[name]) ? stored[name] : null;
    if (typedCurrent(typedIn[name], old)) continue;
    const current = Number(sent.current ?? old?.current);
    const max = Number(sent.max);
    if (current > max) data[name] = { ...sent, current: max };
  }
}

/** Moves the pools in `data`; returns the held points when they changed. */
async function movePools(
  stored: Doc,
  data: Doc,
  picks: IClassPicks | null | undefined
): Promise<IKitState['held'] | null | undefined> {
  const swapped =
    'archetype' in data && slugOf(data.archetype) !== slugOf(stored.archetype);
  const classId = String(stored.classId ?? '');
  const left = 'classId' in data && String(data.classId ?? '') !== classId;
  if (left) {
    dropMana(stored, data);
    return;
  }
  const state = kitStateOf(stored);
  // A staff edit of the picks may change the attribute that feeds Chi.
  const recast =
    picks !== undefined &&
    classEnergyAttribute(picks?.choices) !==
      classEnergyAttribute(state.picks?.choices);
  if (!isRecord(data.playerStats) && !swapped && !recast) return;
  if (!/^[0-9a-f]{24}$/i.test(classId)) return;

  const stats = {
    ...state.stats,
    ...(isRecord(data.playerStats)
      ? (data.playerStats as IKitState['stats'])
      : {}),
  };
  const klass = await CharacterClassModel.findById(classId)
    .select('edition kit')
    .lean<{ edition?: number; kit?: IClassKit }>();
  if (klass?.edition !== 2 || !klass.kit) return;
  const { hp, chi, mana, held } = conEditPools(
    klass.kit,
    state,
    stats,
    swapped ? slugOf(data.archetype) : state.archetypeSlug,
    picks === undefined ? state.picks : (picks ?? {})
  );

  if (hp !== undefined) {
    const before = isRecord(stored.combat) ? stored.combat : {};
    const combat = isRecord(data.combat) ? data.combat : before;
    const oldHp = isRecord(before.hp) ? before.hp : {};
    const sentHp = isRecord(combat.hp) ? combat.hp : oldHp;
    if (!typed(sentHp.value, oldHp.value)) {
      data.combat = { ...combat, hp: { ...sentHp, value: hp } };
    }
  }
  if (chi && state.chi) {
    const sent = isRecord(data.chi) ? data.chi : {};
    data.chi = {
      ...sent,
      max: typed(sent.max, state.chi.max) ? sent.max : chi.max,
      current: typed(sent.current, state.chi.current)
        ? sent.current
        : chi.current,
    };
  }
  if (mana === null) {
    dropMana(stored, data);
    // Kept by what the staff typed: nothing of it goes out of sight.
    if (data.mana !== null && held !== undefined) {
      return { ...held, mana: state.held?.mana };
    }
  }
  // An explicit `mana: null` in the save is the staff removing it.
  else if (mana && data.mana !== null) {
    const sent = isRecord(data.mana) ? data.mana : {};
    const before = isRecord(stored.mana) ? stored.mana : {};
    data.mana = {
      ...sent,
      max: typed(sent.max, before.max) ? sent.max : mana.max,
      current: typedCurrent(sent, isRecord(stored.mana) ? stored.mana : null)
        ? sent.current
        : mana.current,
    };
  }
  return held;
}
