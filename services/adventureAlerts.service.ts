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
   * Forum-relative link to the topic's last post, whatever the kind:
   * `/t{topicId}[p{start}]-{slug}#{lastPostId}` (`p{start}`: from page 2 on).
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

/** Offset of the last page, as Forumeiros writes it in topic URLs. */
const lastPageStart = (postCount = 0, pageSize = 0): number =>
  postCount > 0 && pageSize > 0
    ? Math.floor((postCount - 1) / pageSize) * pageSize
    : 0;

export const buildAlertPath = (
  topicId: number,
  slug: string | undefined,
  lastPostId: number,
  postCount?: number,
  pageSize?: number
): string => {
  const start = lastPageStart(postCount, pageSize);
  return `/t${topicId}${start ? `p${start}` : ''}-${cleanSlug(slug)}#${lastPostId}`;
};

/** Adventure fields `buildAdventureAlerts` reads. */
export const ALERT_ADVENTURE_FIELDS =
  'forumTopicId topicTitle narratorForumUserId narratorUsername participants.playerId participants.addedAt participants.watchingSince watchers rounds.round postWatch startNotice createdAt';

export interface IAlertAdventure {
  _id?: Types.ObjectId;
  createdAt?: Date;
  /** The "adventure started" message is still owed. */
  startNotice?: boolean;
  forumTopicId: number;
  topicTitle?: string;
  narratorForumUserId: number;
  narratorUsername?: string;
  participants: {
    playerId: Types.ObjectId;
    addedAt?: Date;
    watchingSince?: Date;
  }[];
  watchers?: { forumUserId: number; username: string; addedAt?: Date }[];
  /** One per finish: tells a reopened adventure from the one before. */
  rounds?: unknown[];
  postWatch?: IAdventurePostWatch | null;
}

/** Watchers seen as sheets: the round math only needs the owner. */
export const watcherSheets = (watchers: IAlertAdventure['watchers']) =>
  (watchers ?? []).map((w) => ({
    ownerForumUserId: w.forumUserId,
    ownerUsername: w.username,
    status: null,
  }));

export interface IAlertSheet {
  _id: Types.ObjectId;
  ownerForumUserId?: number | null;
  ownerUsername?: string | null;
  status?: string | null;
}

/** One alert for one person, with what the external channels need on top. */
export interface IAdventureAlert {
  forUserId: number;
  /** Post the alert is about (`lastPlayer`/`allPosted`: the last post). */
  postId: number;
  roundPostId: number;
  /** Who posted in this round (oldest first), for grouped texts. */
  playerNames: string[];
  narratorName: string;
  /** `lastPlayer`: forum name of who is missing, when the sheet has it. */
  missingName?: string;
  /** The post reuses the id of a deleted one: its mark says nothing. */
  reposted?: boolean;
  alert: IPublicAlert;
}

export async function loadAlertSheets(
  advs: IAlertAdventure[]
): Promise<Map<string, IAlertSheet>> {
  const sheets = await PlayerModel.find({
    _id: { $in: advs.flatMap((a) => a.participants.map((p) => p.playerId)) },
  })
    .select('ownerForumUserId ownerUsername status')
    .lean<IAlertSheet[]>();
  return new Map(sheets.map((s) => [String(s._id), s]));
}

/**
 * Every alert of an ACTIVE adventure, for every recipient. Pure: shared by the
 * forum's bell and the external channels' dispatcher.
 */
export function buildAdventureAlerts(
  adv: IAlertAdventure,
  sheetsById: Map<string, IAlertSheet>
): IAdventureAlert[] {
  const watch = adv.postWatch;
  if (!watch) return [];
  const people = [
    ...adv.participants.flatMap((p) => {
      const s = sheetsById.get(String(p.playerId));
      return s ? [s] : [];
    }),
    ...watcherSheets(adv.watchers),
  ];
  const expected = expectedPlayers({
    participants: people,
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
    stamps: watch.stamps,
  });
  if (!derived.length) return [];
  const roundPostId = watch.roundPostId!;
  const players = new Set(expected);
  const playerNames = [...(watch.posters ?? [])]
    .filter((p) => players.has(p.userId) && p.postId > roundPostId)
    .sort((a, b) => a.postId - b.postId)
    .map((p) => cleanActorName(p.name));
  const narratorName = cleanActorName(adv.narratorUsername);
  return derived.map((alert) => {
    const postId = alert.postId ?? watch.lastPostId;
    return {
      forUserId: alert.forUserId,
      postId,
      roundPostId,
      playerNames,
      narratorName,
      ...(alert.reposted ? { reposted: true } : {}),
      ...(alert.kind === 'lastPlayer'
        ? {
            missingName: cleanActorName(
              [...sheetsById.values(), ...watcherSheets(adv.watchers)].find(
                (s) => s.ownerForumUserId === alert.forUserId && s.ownerUsername
              )?.ownerUsername
            ),
          }
        : {}),
      alert: {
        id: alert.key,
        kind: alert.kind,
        topicId: adv.forumTopicId,
        topicTitle: adv.topicTitle || `Tópico ${adv.forumTopicId}`,
        path: buildAlertPath(
          adv.forumTopicId,
          watch.slug,
          watch.lastPostId,
          watch.postCount,
          watch.pageSize
        ),
        ...(alert.actorName !== undefined
          ? { actorName: cleanActorName(alert.actorName) }
          : {}),
      },
    };
  });
}

/** Active adventures the user plays in (sheet or not) or narrates. */
export async function findActiveAdventuresFor(
  forumUserId: number
): Promise<IAlertAdventure[]> {
  const owned = await PlayerModel.find({
    ownerForumUserId: forumUserId,
    $or: [{ status: 'approved' }, { status: null }],
  })
    .select('_id')
    .lean<{ _id: Types.ObjectId }[]>();
  return Adventure.find({
    status: 'active',
    $or: [
      { narratorForumUserId: forumUserId },
      { 'participants.playerId': { $in: owned.map((p) => p._id) } },
      { 'watchers.forumUserId': forumUserId },
    ],
  })
    .select(ALERT_ADVENTURE_FIELDS)
    .limit(100)
    .lean<IAlertAdventure[]>();
}

export async function getAlertStateForUser(
  forumUserId: number
): Promise<IUserAlertState> {
  const advs = await findActiveAdventuresFor(forumUserId);

  const state: IUserAlertState = {
    live: advs.length > 0,
    topicIds: advs.map((a) => a.forumTopicId),
    alerts: [],
  };
  const watched = advs.filter((a) => a.postWatch);
  if (!watched.length) return state;

  const byId = await loadAlertSheets(watched);
  for (const adv of watched) {
    for (const item of buildAdventureAlerts(adv, byId)) {
      if (item.forUserId === forumUserId) state.alerts.push(item.alert);
    }
  }
  return state;
}

export async function getAlertsForUser(
  forumUserId: number
): Promise<IPublicAlert[]> {
  return (await getAlertStateForUser(forumUserId)).alerts;
}
