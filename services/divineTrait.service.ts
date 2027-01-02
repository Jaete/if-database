import PlayerModel from '../db/players/players';
import DeityModel from '../db/deities/deities';
import type { IAuditActor } from '../db/sheetAudit/sheetAudit.d';
import { findDevotionDeity } from '../lib/pantheon/devotion';
import {
  divineGrantsOf,
  divineSheetOf,
  pickedProficiency,
  type IDivinePick,
  type IDivineSheet,
} from '../lib/pantheon/divineGrants';
import { rawSheet, recordAudit } from './sheetAudit';

export class DivineTraitError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'DivineTraitError';
    this.status = status;
  }
}

async function deityOf(value: string | undefined) {
  if (!value) return undefined;
  const deities = await DeityModel.find()
    .select('-_id slug name')
    .lean<{ slug: string; name: string }[]>();
  return findDevotionDeity(value, deities);
}

/** What the sheet's "Adoração" gives it, for the read of the sheet. */
export async function resolveDivineSheet(player: {
  _id?: unknown;
  deity?: string;
  divinePick?: IDivinePick;
}): Promise<IDivineSheet | undefined> {
  const deity = await deityOf(player.deity);
  if (!deity) return undefined;
  const grants = divineGrantsOf(deity.slug);
  if (Object.keys(grants).length === 0) return undefined;
  const stored = grants.swim
    ? await PlayerModel.findById(player._id)
        .select('creation.staffSpeed')
        .lean<{ creation?: { staffSpeed?: { swim?: number } } }>()
    : null;
  return divineSheetOf(
    deity.slug,
    player.divinePick,
    stored?.creation?.staffSpeed?.swim !== undefined
  );
}

/**
 * The proficiency of a "X ou Y" trait. The owner picks once; the staff may
 * change it.
 */
export async function chooseDivineProficiency(
  playerId: string,
  skill: string,
  actor: IAuditActor & { isStaff: boolean }
) {
  const player = await PlayerModel.findById(playerId)
    .select('deity divinePick status')
    .lean<{ deity?: string; divinePick?: IDivinePick; status?: string }>();
  if (!player) throw new DivineTraitError('Ficha não encontrada.', 404);
  if (player.status && player.status !== 'approved') {
    throw new DivineTraitError('A ficha ainda está em criação.', 409);
  }
  const deity = await deityOf(player.deity);
  const options = deity ? divineGrantsOf(deity.slug).choice : undefined;
  if (!deity || !options?.includes(skill)) {
    throw new DivineTraitError('Esta escolha não está disponível.', 409);
  }
  if (!actor.isStaff && pickedProficiency(deity.slug, player.divinePick)) {
    throw new DivineTraitError(
      'A perícia já foi escolhida. Só a staff pode trocar.',
      409
    );
  }
  const before = await rawSheet(playerId);
  await PlayerModel.updateOne(
    { _id: playerId },
    { $set: { divinePick: { deity: deity.slug, skill } } }
  );
  await recordAudit(
    playerId,
    before,
    () => rawSheet(playerId),
    { username: actor.username, forumUserId: actor.forumUserId },
    'pending-pick'
  );
}
