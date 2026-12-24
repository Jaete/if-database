// Not 'use server': the caller resolves WHO is asking from the session and
// passes the forum id in, so this must never be postable from a browser.
import CharacterClassModel from '../db/classes/classes';
import PlayerModel from '../db/players/players';

export interface IOwnClassSheet {
  id: string;
  name: string;
  level: number;
  archetype?: string;
}

/**
 * The reader's own player sheets of a class (or of the class it replaces), for
 * the "Meu <classe>" lens. Read only. The caller connects to the database.
 */
export async function getOwnClassSheets(
  slug: string,
  forumUserId: number
): Promise<IOwnClassSheet[]> {
  const classes = await CharacterClassModel.find({
    $or: [{ slug }, { supersededBy: slug }],
  })
    .select('_id')
    .lean<{ _id: unknown }[]>();
  if (!classes.length) return [];

  const docs = await PlayerModel.find({
    ownerForumUserId: forumUserId,
    classId: { $in: classes.map((c) => String(c._id)) },
    status: { $ne: 'blank' },
  })
    .select('name level archetype')
    .sort({ name: 1 })
    .lean<
      {
        _id: unknown;
        name?: string;
        level?: number;
        archetype?: { slug?: string };
      }[]
    >();

  return docs.map((d) => ({
    id: String(d._id),
    name: d.name || 'Ficha sem nome',
    level: d.level || 1,
    ...(d.archetype?.slug ? { archetype: d.archetype.slug } : {}),
  }));
}

/** The same, for every class at once: the picker opens classes on the fly. */
export async function getOwnSheetsBySlug(
  forumUserId: number
): Promise<Record<string, IOwnClassSheet[]>> {
  const owned = await PlayerModel.find({
    ownerForumUserId: forumUserId,
    status: { $ne: 'blank' },
  })
    .select('classId')
    .lean<{ classId?: unknown }[]>();
  const ids = [...new Set(owned.map((p) => String(p.classId ?? '')))].filter(
    Boolean
  );
  if (!ids.length) return {};
  const classes = await CharacterClassModel.find({ _id: { $in: ids } })
    .select('slug')
    .lean<{ slug: string }[]>();
  const entries = await Promise.all(
    classes.map(
      async (c) =>
        [c.slug, await getOwnClassSheets(c.slug, forumUserId)] as const
    )
  );
  return Object.fromEntries(entries);
}
