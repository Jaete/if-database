// Personal blocks of the home screen. Callers MUST pass the session returned by
// getAuthorizedSession(): nothing here checks who is asking.

import Adventure from '../db/adventures/adventures';
import Citizen from '../db/citizens/citizens';
import CharacterClass from '../db/classes/classes';
import Item from '../db/items/items';
import Monster from '../db/monsters/monsters';
import Player from '../db/players/players';
import Race from '../db/races/races';
import Spell from '../db/spells/spells';
import Summon from '../db/summons/summons';
import Talent from '../db/talents/talents';
import type { TUse } from '../db/summons/summon';
import { adventureLabel } from '../lib/adventure';
import { adventureTurn, isViewerTurn } from '../lib/adventureTurn';
import type { PlayerStatus } from '../lib/creation';
import type {
  IHomeAdventure,
  IHomeQueuedSheet,
  IHomeRace,
  IHomeSheet,
  IHomeSummary,
} from '../lib/homeSummary';
import { canManageAdventures, canModerateSheets, isStaff } from '../lib/roles';
import { xpProgress } from '../lib/xp';
import {
  buildAlertPath,
  findActiveAdventuresFor,
  loadAlertSheets,
  watcherSheets,
} from './adventureAlerts.service';
import { catalogFilter } from './summon.service';

interface ISession {
  username: string;
  role: string;
  forumUserId?: number;
}

const QUEUE_LIMIT = 5;
const FALLBACK_FORUM_ORIGIN = 'https://isekaifantasy.forumbrasil.net';

/** One failed block never takes the screen down. */
async function safe<T>(label: string, run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    console.error(`Home summary (${label}) failed:`, error);
    return null;
  }
}

interface ISheetDoc {
  slug: string;
  name?: string;
  race?: string;
  class?: string;
  level?: number;
  experience?: { current?: unknown };
  status?: PlayerStatus;
  image?: string;
  ownerUsername?: string;
  creation?: { submittedAt?: string };
}

const sheetName = (name?: string) => name || 'Ficha em criação';

function toSheet(doc: ISheetDoc, role: string): IHomeSheet {
  const accepted = !doc.status || doc.status === 'approved';
  let xp: IHomeSheet['xp'] = null;
  if (accepted && typeof doc.level === 'number' && doc.level >= 1) {
    const { into, needed, earned } = xpProgress(
      doc.level,
      Number(doc.experience?.current) || 0
    );
    xp = { into, needed, earned };
  }
  return {
    slug: doc.slug,
    name: sheetName(doc.name),
    race: doc.race,
    class: doc.class,
    level: doc.level,
    image: doc.image,
    status: doc.status,
    // /players redacts blank and draft sheets for anyone who is not staff.
    linked: isStaff(role) || (doc.status !== 'blank' && doc.status !== 'draft'),
    xp,
  };
}

async function ownSheets({ forumUserId, role }: ISession) {
  // Never query with an undefined owner: it would match ownerless sheets.
  if (typeof forumUserId !== 'number') return { featured: null, more: 0 };
  const docs = await Player.find({ ownerForumUserId: forumUserId })
    .select('slug name race class level experience status image updatedAt')
    .sort({ updatedAt: -1 })
    .lean<ISheetDoc[]>();
  return {
    featured: docs.length ? toSheet(docs[0], role) : null,
    more: Math.max(0, docs.length - 1),
  };
}

async function ownAdventures(forumUserId: number): Promise<IHomeAdventure[]> {
  const adventures = await findActiveAdventuresFor(forumUserId);
  if (!adventures.length) return [];
  const sheets = await loadAlertSheets(adventures);
  const origin = (process.env.FORUM_ORIGIN || FALLBACK_FORUM_ORIGIN).replace(
    /\/+$/,
    ''
  );

  return adventures
    .map((adv) => {
      const watch = adv.postWatch;
      const turn = adventureTurn({
        userId: forumUserId,
        narratorUserId: adv.narratorForumUserId,
        people: [
          ...adv.participants.flatMap((p) => {
            const sheet = sheets.get(String(p.playerId));
            return sheet ? [sheet] : [];
          }),
          ...watcherSheets(adv.watchers),
        ],
        watch,
      });
      const path = watch?.lastPostId
        ? buildAlertPath(adv.forumTopicId, watch.slug, watch.lastPostId)
        : `/t${adv.forumTopicId}-`;
      return {
        ...turn,
        topicId: adv.forumTopicId,
        title: adventureLabel(adv.forumTopicId, adv.topicTitle),
        narrator: adv.narratorUsername,
        url: `${origin}${path}`,
      };
    })
    .sort(
      (a, b) => Number(isViewerTurn(b.state)) - Number(isViewerTurn(a.state))
    );
}

async function approvalQueue({ forumUserId }: ISession) {
  const filter = {
    status: 'submitted' as const,
    // Nobody moderates their own sheet.
    ...(typeof forumUserId === 'number'
      ? { ownerForumUserId: { $ne: forumUserId } }
      : {}),
  };
  const [docs, total] = await Promise.all([
    Player.find(filter)
      .select(
        'slug name race class image ownerUsername creation.submittedAt updatedAt'
      )
      .sort({ updatedAt: 1 })
      .limit(QUEUE_LIMIT)
      .lean<ISheetDoc[]>(),
    Player.countDocuments(filter),
  ]);
  const items: IHomeQueuedSheet[] = docs.map((doc) => ({
    slug: doc.slug,
    name: sheetName(doc.name),
    race: doc.race,
    class: doc.class,
    image: doc.image,
    owner: doc.ownerUsername,
    submittedAt: doc.creation?.submittedAt,
  }));
  return { items, more: Math.max(0, total - items.length) };
}

async function showcaseRaces(): Promise<IHomeRace[]> {
  const docs = await Race.aggregate<{
    slug: string;
    name: string;
    images: { url: string }[];
  }>([
    { $match: { 'images.0.url': { $exists: true } } },
    { $sample: { size: 3 } },
    { $project: { _id: 0, slug: 1, name: 1, images: 1 } },
  ]);
  return docs.map(({ slug, name, images }) => ({
    slug,
    name,
    image: images[0].url,
  }));
}

/** A draft species only exists for the staff. */
const speciesCount = async (use: TUse, role: string) =>
  Summon.countDocuments({
    ...catalogFilter(use),
    ...(isStaff(role) ? {} : { status: 'published' }),
  });

/** Only for the narrow list; a section that fails just shows no number. */
async function sectionCounts(role: string) {
  const queries: [string, () => Promise<number>][] = [
    ['/monsters', async () => Monster.estimatedDocumentCount()],
    ['/summons', () => speciesCount('summon', role)],
    ['/animals', () => speciesCount('animal', role)],
    ['/citizens', async () => Citizen.estimatedDocumentCount()],
    ['/races', async () => Race.estimatedDocumentCount()],
    ['/players', async () => Player.estimatedDocumentCount()],
    ['/classes', async () => CharacterClass.estimatedDocumentCount()],
    ['/spells', async () => Spell.estimatedDocumentCount()],
    ['/talents', async () => Talent.estimatedDocumentCount()],
    ['/items', async () => Item.estimatedDocumentCount()],
  ];
  if (canManageAdventures(role)) {
    queries.push([
      '/aventuras',
      async () => Adventure.countDocuments({ status: 'active' }),
    ]);
  }
  const entries = await Promise.all(
    queries.map(async ([href, run]) => [href, await safe(href, run)] as const)
  );
  return Object.fromEntries(
    entries.filter((entry): entry is [string, number] => entry[1] !== null)
  );
}

export async function getHomeSummary(session: ISession): Promise<IHomeSummary> {
  const { username, role, forumUserId } = session;
  const [sheets, adventures, queue, counts] = await Promise.all([
    safe('sheets', () => ownSheets(session)),
    safe('adventures', async () =>
      typeof forumUserId === 'number' ? ownAdventures(forumUserId) : []
    ),
    canModerateSheets(role)
      ? safe('queue', () => approvalQueue(session))
      : null,
    sectionCounts(role),
  ]);
  const races =
    sheets && !sheets.featured ? await safe('races', showcaseRaces) : null;

  return {
    owner: { username, forumUserId: forumUserId ?? null },
    sheets,
    adventures,
    queue,
    races,
    counts,
  };
}
