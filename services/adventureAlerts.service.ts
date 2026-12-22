import type { Types } from 'mongoose';
import Adventure from '../db/adventures/adventures';
import PlayerModel from '../db/players/players';
import type { IAdventurePostWatch } from '../db/adventures/adventure';
import {
  cleanActorName,
  deriveAlerts,
  expectedPlayers,
  type PostAlertKind,
} from '../lib/adventurePostRound';

/** What the forum script gets: no internal ids, only public forum data. */
export interface IPublicAlert {
  /** Stable per round and person (see `deriveAlerts`). */
  id: string;
  kind: PostAlertKind;
  topicId: number;
  topicTitle: string;
  /** `playerPosted` and `narratorPosted`: forum name of the author (text, ≤ 60 chars). */
  actorName?: string;
  /**
   * Forum-relative link to the last post (`narratorPosted`: the narrator's): `/t{topicId}-{slug}#{lastPostId}`.
   * The slug is the topic's (lowercase a-z0-9-) when known, else empty, so
   * `/t290-#123` (the forum ignores the slug). Always matches
   * `/^\/t\d{1,9}(p\d+)?-[a-z0-9-]*#\d+$/`.
   */
  path: string;
}

export interface IUserAlertState {
  /** True when the user is in (or narrates) an active adventure. */
  live: boolean;
  /** Topics of those adventures, for the live stream. */
  topicIds: number[];
  alerts: IPublicAlert[];
}

const cleanSlug = (slug: string | undefined): string =>
  (slug ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 200);

export const buildAlertPath = (
  topicId: number,
  slug: string | undefined,
  lastPostId: number
): string => `/t${topicId}-${cleanSlug(slug)}#${lastPostId}`;

interface IAlertAdventure {
  forumTopicId: number;
  topicTitle?: string;
  narratorForumUserId: number;
  narratorUsername?: string;
  participants: { playerId: Types.ObjectId }[];
  postWatch?: IAdventurePostWatch | null;
}

export async function getAlertStateForUser(
  forumUserId: number
): Promise<IUserAlertState> {
  const owned = await PlayerModel.find({
    ownerForumUserId: forumUserId,
    $or: [{ status: 'approved' }, { status: null }],
  })
    .select('_id')
    .lean<{ _id: Types.ObjectId }[]>();
  const advs = await Adventure.find({
    status: 'active',
    $or: [
      { narratorForumUserId: forumUserId },
      { 'participants.playerId': { $in: owned.map((p) => p._id) } },
    ],
  })
    .select(
      'forumTopicId topicTitle narratorForumUserId narratorUsername participants.playerId postWatch'
    )
    .limit(100)
    .lean<IAlertAdventure[]>();

  const state: IUserAlertState = {
    live: advs.length > 0,
    topicIds: advs.map((a) => a.forumTopicId),
    alerts: [],
  };
  const watched = advs.filter((a) => a.postWatch);
  if (!watched.length) return state;

  const sheets = await PlayerModel.find({
    _id: { $in: watched.flatMap((a) => a.participants.map((p) => p.playerId)) },
  })
    .select('ownerForumUserId status')
    .lean<
      {
        _id: Types.ObjectId;
        ownerForumUserId?: number | null;
        status?: string | null;
      }[]
    >();
  const byId = new Map(sheets.map((s) => [String(s._id), s]));

  for (const adv of watched) {
    const watch = adv.postWatch!;
    const expected = expectedPlayers({
      participants: adv.participants.flatMap((p) => {
        const s = byId.get(String(p.playerId));
        return s ? [s] : [];
      }),
      narratorUserId: adv.narratorForumUserId,
    });
    const derived = deriveAlerts({
      status: 'active',
      problem: watch.problem ?? null,
      roundPostId: watch.roundPostId,
      postedUserIds: watch.postedUserIds,
      expected,
      narratorUserId: adv.narratorForumUserId,
      topicId: adv.forumTopicId,
      posters: watch.posters ?? [],
      narratorName: adv.narratorUsername,
    });
    for (const alert of derived) {
      if (alert.forUserId !== forumUserId) continue;
      state.alerts.push({
        id: alert.key,
        kind: alert.kind,
        topicId: adv.forumTopicId,
        topicTitle: adv.topicTitle || `Tópico ${adv.forumTopicId}`,
        path: buildAlertPath(
          adv.forumTopicId,
          watch.slug,
          alert.postId !== undefined ? alert.postId : watch.lastPostId
        ),
        ...(alert.actorName !== undefined
          ? { actorName: cleanActorName(alert.actorName) }
          : {}),
      });
    }
  }
  return state;
}

export async function getAlertsForUser(
  forumUserId: number
): Promise<IPublicAlert[]> {
  return (await getAlertStateForUser(forumUserId)).alerts;
}
