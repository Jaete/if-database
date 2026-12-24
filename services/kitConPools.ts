import CharacterClassModel from '../db/classes/classes';
import type { IClassKit } from '../db/classDrafts/classKit.d';
import { conEditPools, kitStateOf, type IKitState } from '../lib/levelUpKit';

type Doc = Record<string, unknown>;

const isRecord = (v: unknown): v is Doc =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Whether the save carries a value of its own, not the stored one echoed. */
const typed = (sent: unknown, stored: unknown) =>
  sent !== undefined && sent !== null && Number(sent) !== Number(stored);

/**
 * Staff edit of a class 2.0 sheet: a permanent CON change moves the maximum HP
 * and Chi in the same save. A value the staff typed for them wins. Changes
 * `data`, the body about to be written; `stored` is the sheet as it is.
 */
export async function applyKitConPools(stored: Doc, data: Doc): Promise<void> {
  if (!isRecord(data.playerStats)) return;
  const classId = String(stored.classId ?? '');
  if (!/^[0-9a-f]{24}$/i.test(classId)) return;
  if ('classId' in data && String(data.classId ?? '') !== classId) return;

  const state = kitStateOf(stored);
  const stats = {
    ...state.stats,
    ...(data.playerStats as IKitState['stats']),
  };
  const klass = await CharacterClassModel.findById(classId)
    .select('edition kit')
    .lean<{ edition?: number; kit?: IClassKit }>();
  if (klass?.edition !== 2 || !klass.kit) return;
  const { hp, chi } = conEditPools(klass.kit, state, stats);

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
}
