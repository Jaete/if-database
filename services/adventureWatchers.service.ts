/** Players in an adventure without a sheet: they only get the post alerts. */
import Adventure from '../db/adventures/adventures';
import PlayerModel from '../db/players/players';
import UserModel from '../db/users/users';
import type { IAdventure } from '../db/adventures/adventure';
import { escapeRegex } from '../lib/adventure';
import { createFixedWindowLimiter } from '../lib/fixedWindowLimiter';
import {
  AdventureError,
  ensureIndexes,
  requireAdventure,
  requireEditor,
  toView,
  type IAdventureActor,
  type IAdventureView,
} from './adventure.service';

export const WATCHERS_MAX = 20;
export const PLAYER_SEARCH_MIN = 2;
export const PLAYER_SEARCH_LIMIT = 10;
const searchLimiter = createFixedWindowLimiter(60, 60_000);

export interface IPlayerSearchResult {
  forumUserId: number;
  name: string;
  avatarUrl?: string;
}

/** Ids that cannot be added: the narrator and who is already in. */
async function takenIds(adv: IAdventure): Promise<Set<number>> {
  const owners = adv.participants.length
    ? await PlayerModel.find({
        _id: { $in: adv.participants.map((p) => p.playerId) },
      })
        .select('ownerForumUserId')
        .lean<{ ownerForumUserId?: number }[]>()
    : [];
  return new Set([
    adv.narratorForumUserId,
    ...(adv.watchers ?? []).map((w) => w.forumUserId),
    ...owners.flatMap((o) =>
      typeof o.ownerForumUserId === 'number' ? [o.ownerForumUserId] : []
    ),
  ]);
}

function requireOpen(adv: IAdventure) {
  if (adv.status !== 'active') {
    throw new AdventureError('Esta aventura já foi finalizada.', 409);
  }
}

export async function searchPlayers(
  topicId: number,
  actor: IAdventureActor | null,
  query: string
): Promise<IPlayerSearchResult[]> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  requireOpen(adv);
  const text = query.trim().slice(0, 60);
  if (text.length < PLAYER_SEARCH_MIN) return [];
  if (!searchLimiter.hit(String(actor!.forumUserId))) {
    throw new AdventureError('Muitas buscas seguidas. Aguarde um pouco.', 429);
  }
  const users = await UserModel.find({
    forumUserId: { $gt: 0, $nin: [...(await takenIds(adv))] },
    username: new RegExp(escapeRegex(text), 'i'),
  })
    .select('forumUserId username avatarUrl')
    .sort({ username: 1 })
    .limit(PLAYER_SEARCH_LIMIT)
    .lean<{ forumUserId: number; username: string; avatarUrl?: string }[]>();
  return users.map((u) => ({
    forumUserId: u.forumUserId,
    name: u.username,
    ...(u.avatarUrl ? { avatarUrl: u.avatarUrl } : {}),
  }));
}

export async function addWatcher(
  topicId: number,
  forumUserId: number,
  actor: IAdventureActor | null
): Promise<IAdventureView> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  requireOpen(adv);
  const user =
    Number.isSafeInteger(forumUserId) && forumUserId > 0
      ? await UserModel.findOne({ forumUserId })
          .select('username')
          .lean<{ username: string }>()
      : null;
  if (!user) throw new AdventureError('Jogador não encontrado.', 404);
  if (forumUserId === adv.narratorForumUserId) {
    throw new AdventureError('O narrador não entra como jogador.', 403);
  }
  if ((await takenIds(adv)).has(forumUserId)) {
    throw new AdventureError('Esse jogador já está na aventura.', 409);
  }
  if ((adv.watchers?.length ?? 0) >= WATCHERS_MAX) {
    throw new AdventureError(
      `No máximo ${WATCHERS_MAX} jogadores sem ficha por aventura.`,
      409
    );
  }
  await ensureIndexes();
  // `updatedAt`: a sheet or another player added meanwhile wins the race.
  const res = await Adventure.updateOne(
    { _id: adv._id, status: 'active', updatedAt: adv.updatedAt },
    {
      $push: {
        watchers: {
          forumUserId,
          username: user.username,
          addedAt: new Date(),
          addedByForumUserId: actor!.forumUserId,
        },
      },
    }
  );
  if (res.matchedCount === 0) {
    throw new AdventureError('A aventura mudou. Tente de novo.', 409);
  }
  return toView(await requireAdventure(topicId), true);
}

export async function removeWatcher(
  topicId: number,
  forumUserId: number,
  actor: IAdventureActor | null
): Promise<IAdventureView> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  requireOpen(adv);
  const res = await Adventure.updateOne(
    { _id: adv._id, status: 'active', 'watchers.forumUserId': forumUserId },
    { $pull: { watchers: { forumUserId } } }
  );
  if (res.modifiedCount === 0) {
    throw new AdventureError('Esse jogador não está na aventura.', 404);
  }
  return toView(await requireAdventure(topicId), true);
}
