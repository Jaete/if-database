/** Medals belong to the forum account. Only narrators and admins manage them. */
import { isValidObjectId, type Types } from 'mongoose';
import ImageModel from '../db/images/images';
import MedalModel from '../db/medals/medals';
import MedalGrantModel from '../db/medalGrants/medalGrants';
import PlayerModel from '../db/players/players';
import UserModel from '../db/users/users';
import { escapeRegex } from '../lib/adventure';
import {
  DEFAULT_MEDAL_ICON,
  MEDAL_GRANT_MAX,
  isForumUserId,
  medalDescriptionError,
  medalTitleError,
  medalTitleKey,
  type IMedalAccount,
  type IMedalGrantResult,
  type IMedalImportResult,
  type IMedalPickerData,
  type IMedalView,
  type IPublicMedal,
} from '../lib/medal';
import { MEDAL_IMPORT_MAX, isImportIcon } from '../lib/medalImport';
import { isUploadedImageUrl, uploadedImageId } from '../lib/imageUrl';
import { canManageMedals } from '../lib/roles';
import { deleteUnreferencedImages, uploadedImageIds } from './image.service';

export class MedalError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

/** Who is calling, with the role read fresh from the database. */
export interface IMedalActor {
  username: string;
  role: string;
  forumUserId?: number;
}

export const MEDAL_SEARCH_MIN = 2;
const SEARCH_LIMIT = 20;
const HIDDEN_SHEETS = ['blank', 'draft'];

interface IMedalDocLean {
  _id: Types.ObjectId;
  title: string;
  description: string;
  icon: string;
}

export function requireMedalManager(
  actor: IMedalActor | null
): asserts actor is IMedalActor {
  if (!actor) throw new MedalError('Não autenticado.', 401);
  if (!canManageMedals(actor.role)) {
    throw new MedalError('Só narradores e admins mexem nas medalhas.', 403);
  }
}

/** Paths served by the app must be absolute for whoever is outside it. */
const absolute = (icon: string, base: string) =>
  icon.startsWith('/') ? `${base}${icon}` : icon;

const toPublic = (medal: IMedalDocLean, base = ''): IPublicMedal => ({
  id: String(medal._id),
  title: medal.title,
  description: medal.description,
  icon: absolute(medal.icon, base),
});

const medalId = (id: unknown): string => {
  if (typeof id !== 'string' || !isValidObjectId(id) || id.length !== 24) {
    throw new MedalError('Medalha não encontrada.', 404);
  }
  return id;
};

async function findMedal(id: unknown) {
  const medal = await MedalModel.findById(medalId(id)).lean<IMedalDocLean>();
  if (!medal) throw new MedalError('Medalha não encontrada.', 404);
  return medal;
}

const uploadExists = async (icon: string) => {
  const id = uploadedImageId(icon);
  return !!id && !!(await ImageModel.exists({ _id: id }));
};

// ===== CRUD =====

export async function listMedals(
  actor: IMedalActor | null
): Promise<IMedalView[]> {
  requireMedalManager(actor);
  const [medals, counts] = await Promise.all([
    MedalModel.find().sort({ createdAt: -1, _id: -1 }).lean<IMedalDocLean[]>(),
    MedalGrantModel.aggregate<{ _id: unknown; holders: number }>([
      { $group: { _id: '$medalId', holders: { $sum: 1 } } },
    ]),
  ]);
  const holders = new Map(counts.map((c) => [String(c._id), c.holders]));
  return medals.map((medal) => ({
    ...toPublic(medal),
    holders: holders.get(String(medal._id)) ?? 0,
  }));
}

/**
 * The manual form: every field required, a new icon must be an image sent to
 * the app.
 */
async function readInput(input: unknown, currentIcon?: string) {
  const body = (input ?? {}) as Record<string, unknown>;
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description =
    typeof body.description === 'string' ? body.description.trim() : '';
  const icon = typeof body.icon === 'string' ? body.icon : '';
  const error = medalTitleError(title) ?? medalDescriptionError(description);
  if (error) throw new MedalError(error, 400);
  // Editing may keep the icon the medal has: an imported link or the default.
  const kept = !!icon && icon === currentIcon;
  if (!kept && !(isUploadedImageUrl(icon) && (await uploadExists(icon)))) {
    throw new MedalError('Envie um ícone.', 400);
  }
  return { title, description, icon };
}

export async function createMedal(
  actor: IMedalActor | null,
  input: unknown
): Promise<IMedalView> {
  requireMedalManager(actor);
  const data = await readInput(input);
  const created = await MedalModel.create({
    ...data,
    createdBy: actor.username,
    createdByForumUserId: actor.forumUserId,
  });
  return { ...toPublic(created), holders: 0 };
}

export async function updateMedal(
  actor: IMedalActor | null,
  id: unknown,
  input: unknown
): Promise<IMedalView> {
  requireMedalManager(actor);
  const current = await findMedal(id);
  const data = await readInput(input, current.icon);
  await MedalModel.updateOne({ _id: current._id }, { $set: data });
  if (current.icon !== data.icon) {
    await deleteUnreferencedImages(uploadedImageIds([current.icon]));
  }
  return {
    ...toPublic({ ...data, _id: current._id }),
    holders: await MedalGrantModel.countDocuments({ medalId: current._id }),
  };
}

export async function deleteMedal(
  actor: IMedalActor | null,
  id: unknown
): Promise<{ removedGrants: number }> {
  requireMedalManager(actor);
  const medal = await findMedal(id);
  await MedalModel.deleteOne({ _id: medal._id });
  const { deletedCount } = await MedalGrantModel.deleteMany({
    medalId: medal._id,
  });
  await deleteUnreferencedImages(uploadedImageIds([medal.icon]));
  return { removedGrants: deletedCount };
}

// ===== ACCOUNTS =====

interface ISheetLean {
  name?: string;
  icon?: string;
  image?: string;
  ownerForumUserId: number;
}

interface IUserLean {
  forumUserId: number;
  username: string;
  avatarUrl?: string;
}

/** Names accounts by their sheet, falling back to the app user. */
export async function accountsByIds(
  ids: number[]
): Promise<Map<number, IMedalAccount>> {
  const [users, sheets] = await Promise.all([
    UserModel.find({ forumUserId: { $in: ids } })
      .select('forumUserId username avatarUrl')
      .lean<IUserLean[]>(),
    PlayerModel.find({
      ownerForumUserId: { $in: ids },
      status: { $nin: HIDDEN_SHEETS },
    })
      .select('name icon image ownerForumUserId')
      .sort({ updatedAt: -1 })
      .lean<ISheetLean[]>(),
  ]);
  const userOf = new Map(users.map((u) => [u.forumUserId, u]));
  const sheetOf = new Map<number, ISheetLean>();
  for (const sheet of sheets) {
    if (!sheetOf.has(sheet.ownerForumUserId)) {
      sheetOf.set(sheet.ownerForumUserId, sheet);
    }
  }
  return new Map(
    ids.map((forumUserId) => {
      const user = userOf.get(forumUserId);
      const sheet = sheetOf.get(forumUserId);
      const image = sheet?.icon || sheet?.image || user?.avatarUrl;
      return [
        forumUserId,
        {
          forumUserId,
          name: sheet?.name || user?.username || `Conta nº ${forumUserId}`,
          ...(user ? { account: user.username } : {}),
          ...(image ? { image } : {}),
        },
      ];
    })
  );
}

/** By character name or forum name. */
export async function searchAccounts(
  actor: IMedalActor | null,
  query: string
): Promise<IMedalAccount[]> {
  requireMedalManager(actor);
  const text = query.trim().slice(0, 60);
  if (text.length < MEDAL_SEARCH_MIN) return [];
  const match = new RegExp(escapeRegex(text), 'i');
  const [users, sheets] = await Promise.all([
    UserModel.find({ forumUserId: { $gt: 0 }, username: match })
      .select('forumUserId')
      .sort({ username: 1 })
      .limit(SEARCH_LIMIT)
      .lean<{ forumUserId: number }[]>(),
    PlayerModel.find({
      ownerForumUserId: { $gt: 0 },
      name: match,
      status: { $nin: HIDDEN_SHEETS },
    })
      .select('ownerForumUserId')
      .sort({ name: 1 })
      .limit(SEARCH_LIMIT)
      .lean<{ ownerForumUserId: number }[]>(),
  ]);
  const ids = [
    ...new Set([
      ...sheets.map((s) => s.ownerForumUserId),
      ...users.map((u) => u.forumUserId),
    ]),
  ];
  return [...(await accountsByIds(ids)).values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, SEARCH_LIMIT);
}

export async function listHolders(
  actor: IMedalActor | null,
  id: unknown
): Promise<IMedalAccount[]> {
  requireMedalManager(actor);
  const medal = await findMedal(id);
  const grants = await MedalGrantModel.find({ medalId: medal._id })
    .sort({ grantedAt: -1, _id: -1 })
    .lean<{ forumUserId: number }[]>();
  const accounts = await accountsByIds(grants.map((g) => g.forumUserId));
  return grants.map((g) => accounts.get(g.forumUserId)!);
}

// ===== GRANTS =====

/** Idempotent: an existing grant keeps its date. */
async function upsertGrant(
  actor: IMedalActor,
  medal: Types.ObjectId,
  forumUserId: number
): Promise<{ created: boolean; grantId: string }> {
  const key = { medalId: medal, forumUserId };
  try {
    const res = await MedalGrantModel.updateOne(
      key,
      {
        $setOnInsert: {
          grantedAt: new Date(),
          grantedBy: actor.username,
          grantedByForumUserId: actor.forumUserId,
        },
      },
      { upsert: true }
    );
    if (res.upsertedId) {
      return { created: true, grantId: String(res.upsertedId) };
    }
  } catch (error) {
    // Lost the race for the unique pair: the grant is there.
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  const existing = await MedalGrantModel.findOne(key)
    .select('_id')
    .lean<{ _id: unknown }>();
  return { created: false, grantId: String(existing?._id ?? '') };
}

/**
 * A deletion running at the same time may have cleared the grants before this
 * one was written: looks for the medal again, so no orphan is left behind.
 */
async function grantOne(
  actor: IMedalActor,
  medal: Types.ObjectId,
  forumUserId: number
) {
  const grant = await upsertGrant(actor, medal, forumUserId);
  if (!(await MedalModel.exists({ _id: medal }))) {
    await MedalGrantModel.deleteMany({ medalId: medal });
    throw new MedalError('Medalha não encontrada.', 404);
  }
  return grant;
}

export async function grantMedal(
  actor: IMedalActor | null,
  id: unknown,
  forumUserIds: unknown
): Promise<{ granted: number }> {
  requireMedalManager(actor);
  const ids: unknown[] = Array.isArray(forumUserIds) ? forumUserIds : [];
  if (
    !ids.length ||
    ids.length > MEDAL_GRANT_MAX ||
    !ids.every(isForumUserId)
  ) {
    throw new MedalError('Escolha de 1 a 50 contas válidas.', 400);
  }
  const medal = await findMedal(id);
  let granted = 0;
  for (const forumUserId of new Set(ids as number[])) {
    if ((await grantOne(actor, medal._id, forumUserId)).created) granted += 1;
  }
  return { granted };
}

/** `grantId` narrows the removal to that very grant (the picker's undo). */
export async function revokeMedal(
  actor: IMedalActor | null,
  id: unknown,
  forumUserId: unknown,
  grantId?: unknown
): Promise<void> {
  requireMedalManager(actor);
  if (!isForumUserId(forumUserId)) {
    throw new MedalError('Conta inválida.', 400);
  }
  if (grantId !== undefined && !isValidObjectId(grantId)) {
    throw new MedalError('Concessão inválida.', 400);
  }
  const { deletedCount } = await MedalGrantModel.deleteOne({
    medalId: medalId(id),
    forumUserId,
    ...(grantId !== undefined ? { _id: grantId as string } : {}),
  });
  if (!deletedCount) {
    throw new MedalError('Essa conta não tem esta medalha.', 404);
  }
}

/** Newest first; accounts without medals are left out. */
export async function getMedalsByForumUsers(
  forumUserIds: number[],
  base: string
): Promise<Record<string, IPublicMedal[]>> {
  if (!forumUserIds.length) return {};
  const grants = await MedalGrantModel.find({
    forumUserId: { $in: forumUserIds },
  })
    .sort({ grantedAt: -1, _id: -1 })
    .lean<{ medalId: unknown; forumUserId: number }[]>();
  const medals = await MedalModel.find({
    _id: { $in: grants.map((g) => String(g.medalId)) },
  }).lean<IMedalDocLean[]>();
  const byId = new Map(medals.map((m) => [String(m._id), toPublic(m, base)]));
  const result: Record<string, IPublicMedal[]> = {};
  for (const grant of grants) {
    const medal = byId.get(String(grant.medalId));
    if (medal) (result[grant.forumUserId] ??= []).push(medal);
  }
  return result;
}

// ===== PICKER (embed) =====

export async function getPickerData(
  actor: IMedalActor | null,
  forumUserId: number,
  base: string,
  /** For an account the database does not know (never posted a sheet). */
  lookupName?: (forumUserId: number) => Promise<string | undefined>
): Promise<IMedalPickerData> {
  requireMedalManager(actor);
  if (!isForumUserId(forumUserId)) {
    throw new MedalError('Conta inválida.', 400);
  }
  const [accounts, medals, grants] = await Promise.all([
    accountsByIds([forumUserId]),
    MedalModel.find().sort({ createdAt: -1, _id: -1 }).lean<IMedalDocLean[]>(),
    MedalGrantModel.find({ forumUserId }).lean<{ medalId: unknown }[]>(),
  ]);
  const account = accounts.get(forumUserId)!;
  const unknown = !account.account && account.name.startsWith('Conta nº ');
  const name = (unknown && (await lookupName?.(forumUserId))) || account.name;
  return {
    account: { forumUserId, name },
    medals: medals.map((m) => toPublic(m, base)),
    owned: grants.map((g) => String(g.medalId)),
  };
}

export async function grantFromPicker(
  actor: IMedalActor | null,
  forumUserId: number,
  id: unknown,
  base: string
): Promise<IMedalGrantResult> {
  requireMedalManager(actor);
  if (!isForumUserId(forumUserId)) {
    throw new MedalError('Conta inválida.', 400);
  }
  const medal = await findMedal(id);
  const grant = await grantOne(actor, medal._id, forumUserId);
  const medals = await getMedalsByForumUsers([forumUserId], base);
  return {
    ...grant,
    medal: { id: String(medal._id), title: medal.title },
    medals: medals[forumUserId] ?? [],
  };
}

// ===== IMPORT =====

// One import at a time (single instance): two sends of the same document must
// not both find the titles missing.
let importQueue: Promise<unknown> = Promise.resolve();

async function runImport(
  actor: IMedalActor,
  items: unknown[],
  updateExisting: boolean
): Promise<IMedalImportResult> {
  const existing = await MedalModel.find()
    .sort({ createdAt: 1, _id: 1 })
    .lean<IMedalDocLean[]>();
  const byTitle = new Map<string, IMedalDocLean>();
  for (const medal of existing) {
    const key = medalTitleKey(medal.title);
    if (!byTitle.has(key)) byTitle.set(key, medal);
  }

  const result = { created: 0, updated: 0, ignored: 0, invalid: 0 };
  const seen = new Set<string>();
  const replaced: string[] = [];
  for (const raw of items) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const description =
      typeof item.description === 'string' ? item.description.trim() : '';
    const icon = item.icon;
    const badIcon =
      icon !== undefined &&
      (typeof icon !== 'string' ||
        !isImportIcon(icon) ||
        (isUploadedImageUrl(icon) && !(await uploadExists(icon))));
    if (
      medalTitleError(title) ||
      medalDescriptionError(description) ||
      badIcon
    ) {
      result.invalid += 1;
      continue;
    }
    const key = medalTitleKey(title);
    const found = byTitle.get(key);
    if (seen.has(key) || (found && !updateExisting)) {
      result.ignored += 1;
    } else if (found) {
      await MedalModel.updateOne(
        { _id: found._id },
        { $set: { description, ...(icon ? { icon } : {}) } }
      );
      if (icon && icon !== found.icon) replaced.push(found.icon);
      result.updated += 1;
    } else {
      await MedalModel.create({
        title,
        description,
        icon: icon || DEFAULT_MEDAL_ICON,
        createdBy: actor.username,
        createdByForumUserId: actor.forumUserId,
      });
      result.created += 1;
    }
    seen.add(key);
  }
  await deleteUnreferencedImages(uploadedImageIds(replaced));
  return result;
}

export async function importMedals(
  actor: IMedalActor | null,
  input: unknown
): Promise<IMedalImportResult> {
  requireMedalManager(actor);
  const body = (input ?? {}) as { items?: unknown; updateExisting?: unknown };
  const items = body.items;
  if (!Array.isArray(items) || !items.length) {
    throw new MedalError('Nenhuma medalha para importar.', 400);
  }
  if (items.length > MEDAL_IMPORT_MAX) {
    throw new MedalError(
      `No máximo ${MEDAL_IMPORT_MAX} medalhas por vez.`,
      400
    );
  }
  const run = importQueue.then(() =>
    runImport(actor, items, body.updateExisting === true)
  );
  importQueue = run.catch(() => {});
  return run;
}
