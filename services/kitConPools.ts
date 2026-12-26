import CharacterClassModel from '../db/classes/classes';
import type { IClassKit } from '../db/classDrafts/classKit.d';
import { conEditPools, kitStateOf, type IKitState } from '../lib/levelUpKit';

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

/**
 * Staff edit of a class 2.0 sheet: a permanent attribute change moves the
 * maximum HP, Chi and Mana in the same save, and an archetype taken, swapped or
 * removed moves the maximum Chi and gives or removes Mana. Leaving the class
 * removes it too. A value the staff typed for them wins. Changes `data`, the
 * body about to be written; `stored` is the sheet as it is.
 */
export async function applyKitConPools(stored: Doc, data: Doc): Promise<void> {
  const swapped =
    'archetype' in data && slugOf(data.archetype) !== slugOf(stored.archetype);
  const classId = String(stored.classId ?? '');
  const left = 'classId' in data && String(data.classId ?? '') !== classId;
  if (left) return dropMana(stored, data);
  if (!isRecord(data.playerStats) && !swapped) return;
  if (!/^[0-9a-f]{24}$/i.test(classId)) return;

  const state = kitStateOf(stored);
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
  const { hp, chi, mana } = conEditPools(
    klass.kit,
    state,
    stats,
    swapped ? slugOf(data.archetype) : state.archetypeSlug
  );

  if (hp !== undefined && isRecord(data.playerStats)) {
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
  if (mana === null) dropMana(stored, data);
  // An explicit `mana: null` in the save is the staff removing it.
  else if (mana && data.mana !== null) {
    const sent = isRecord(data.mana) ? data.mana : {};
    const before = isRecord(stored.mana) ? stored.mana : {};
    data.mana = {
      ...sent,
      max: typed(sent.max, before.max) ? sent.max : mana.max,
      current: typed(sent.current, before.current)
        ? sent.current
        : mana.current,
    };
  }
}
