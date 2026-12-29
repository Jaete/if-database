/**
 * Links between player sheets and summon species. Who may call is decided by
 * the route (lib/summonHttp.ts). Every operation by id also checks that the
 * link belongs to the sheet of the URL. Nothing here writes to the species.
 */
import { isValidObjectId, type Types } from 'mongoose';
import PlayerModel from '../db/players/players';
import PlayerSummonModel from '../db/playerSummons/playerSummons';
import type {
  IPlayerSummonDoc,
  IPlayerSummonView,
} from '../db/playerSummons/playerSummon';
import SummonModel from '../db/summons/summons';
import { redactSummon } from '../db/summons/redact';
import type { ISummonView, TUse } from '../db/summons/summon';
import { isImageUrl } from '../lib/imageUrl';
import { visibleFormId } from '../lib/summon/tree';
import { USE_LABELS, usesOf } from '../lib/summon/uses';
import { deleteUnreferencedImages, uploadedImageIds } from './image.service';
import { withStaffFields } from './summon.service';

export class PlayerSummonError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
    this.name = 'PlayerSummonError';
  }
}

export const PLAYER_SUMMON_LIMITS = {
  name: 60,
  caretaker: 120,
  training: 1000,
  raising: 1000,
  notes: 1000,
  url: 2000,
} as const;

const HIDDEN_SHEETS = ['blank', 'draft'];
const EDITABLE = [
  'name',
  'formId',
  'image',
  'category',
  'training',
  'raising',
  'caretaker',
  'notes',
] as const;

type TEditable = (typeof EDITABLE)[number];
/** Only the sent keys; an empty text means "clear the field". */
type TChanges = Partial<Record<TEditable, string>>;

type ILinkDoc = IPlayerSummonDoc & { _id: Types.ObjectId };

async function findSheet(slug: string) {
  const sheet = await PlayerModel.findOne({ slug })
    .select('_id status ownerForumUserId')
    .lean<{
      _id: Types.ObjectId;
      status?: string;
      ownerForumUserId?: number;
    }>();
  if (!sheet) throw new PlayerSummonError('Jogador não encontrado', 404);
  return sheet;
}

/** The forum account that owns the sheet, for the write guard. */
export const getSheetOwner = async (slug: string) =>
  (await findSheet(slug)).ownerForumUserId;

function readChanges(body: unknown, allowed: readonly string[]): TChanges {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PlayerSummonError('Envio inválido.', 400);
  }
  const changes: TChanges = {};
  for (const [key, value] of Object.entries(body)) {
    if (!allowed.includes(key)) {
      throw new PlayerSummonError(`${key}: Campo desconhecido.`, 400);
    }
    if (!(EDITABLE as readonly string[]).includes(key)) continue;
    if (value !== null && typeof value !== 'string') {
      throw new PlayerSummonError(`${key}: Precisa ser um texto.`, 400);
    }
    changes[key as TEditable] = (value ?? '').trim();
  }
  const { image, category } = changes;
  if (category && !Object.hasOwn(USE_LABELS, category)) {
    throw new PlayerSummonError('category: Categoria desconhecida.', 400);
  }
  for (const [key, text, max] of [
    ['name', changes.name, PLAYER_SUMMON_LIMITS.name],
    ['caretaker', changes.caretaker, PLAYER_SUMMON_LIMITS.caretaker],
    ['training', changes.training, PLAYER_SUMMON_LIMITS.training],
    ['raising', changes.raising, PLAYER_SUMMON_LIMITS.raising],
    ['notes', changes.notes, PLAYER_SUMMON_LIMITS.notes],
    ['image', image, PLAYER_SUMMON_LIMITS.url],
  ] as const) {
    if (text && text.length > max) {
      throw new PlayerSummonError(`${key}: Passa de ${max} caracteres.`, 400);
    }
  }
  if (image && !isImageUrl(image)) {
    throw new PlayerSummonError(
      'image: Imagem inválida: use um link http(s) ou um envio.',
      400
    );
  }
  return changes;
}

function requireForm(summon: { forms: { id: string }[] }, formId: string) {
  if (!summon.forms.some((form) => form.id === formId)) {
    throw new PlayerSummonError('formId: Essa forma não existe.', 400);
  }
}

/** A link is only of a use its species has. */
function requireUse(summon: { categories?: TUse[] }, category?: string) {
  const use = (category || 'summon') as TUse;
  if (!usesOf(summon).includes(use)) {
    throw new PlayerSummonError(
      `category: Essa espécie não está em ${USE_LABELS[use]}.`,
      400
    );
  }
}

/** Drops the links whose species the reader may not see (or is gone). */
async function toViews(
  links: ILinkDoc[],
  isStaff: boolean
): Promise<IPlayerSummonView[]> {
  if (!links.length) return [];
  const species = await withStaffFields(
    await SummonModel.find({
      _id: { $in: links.map((link) => link.summonId) },
    }).lean()
  );
  const byId = new Map<string, ISummonView>(species.map((s) => [s._id, s]));
  return links.flatMap((link) => {
    const found = byId.get(String(link.summonId));
    const summon = found && redactSummon(found, isStaff);
    if (!summon) return [];
    const view: IPlayerSummonView = {
      ...JSON.parse(JSON.stringify(link)),
      summon,
    };
    // A hidden form reads as its nearest visible one, without its own image.
    const playerFormId = visibleFormId(found.forms, link.formId);
    if (playerFormId !== link.formId) {
      if (isStaff) view.playerFormId = playerFormId;
      else {
        view.formId = playerFormId;
        delete view.image;
      }
    }
    if (!isStaff) {
      delete view.notes;
      delete view.createdBy;
      delete view.updatedBy;
    }
    return [view];
  });
}

/** The species may be deleted between the check and the write. */
async function viewOf(link: ILinkDoc): Promise<IPlayerSummonView> {
  const [view] = await toViews([link], true);
  if (!view) throw new PlayerSummonError('Espécie não encontrada.', 404);
  return view;
}

export async function listPlayerSummons(slug: string, isStaff: boolean) {
  const sheet = await findSheet(slug);
  if (!isStaff && HIDDEN_SHEETS.includes(sheet.status ?? '')) return [];
  const links = await PlayerSummonModel.find({ playerId: sheet._id })
    .sort({ createdAt: 1, _id: 1 })
    .lean<ILinkDoc[]>();
  return toViews(links, isStaff);
}

export async function linkPlayerSummon(
  slug: string,
  body: unknown,
  username: string
): Promise<IPlayerSummonView> {
  const sheet = await findSheet(slug);
  const changes = readChanges(body, ['summonId', ...EDITABLE]);
  const { summonId } = body as { summonId?: unknown };
  const summon =
    typeof summonId === 'string' && isValidObjectId(summonId)
      ? await SummonModel.findById(summonId).select('forms categories').lean()
      : null;
  if (!summon) {
    throw new PlayerSummonError('summonId: Espécie não encontrada.', 400);
  }
  const formId = changes.formId || summon.forms[0].id;
  requireForm(summon, formId);
  requireUse(summon, changes.category);

  const created = await PlayerSummonModel.create({
    playerId: sheet._id,
    summonId: summon._id,
    formId,
    ...Object.fromEntries(
      EDITABLE.filter((key) => key !== 'formId' && changes[key]).map((key) => [
        key,
        changes[key],
      ])
    ),
    createdBy: username,
  });
  return viewOf(created.toObject() as unknown as ILinkDoc);
}

async function findLink(slug: string, id: string) {
  const sheet = await findSheet(slug);
  const link =
    isValidObjectId(id) && id.length === 24
      ? await PlayerSummonModel.findOne({
          _id: id,
          playerId: sheet._id,
        }).lean<ILinkDoc>()
      : null;
  if (!link) throw new PlayerSummonError('Vínculo não encontrado', 404);
  return link;
}

/** Changing the form keeps the id and the creature's name. */
export async function updatePlayerSummon(
  slug: string,
  id: string,
  body: unknown,
  username: string
): Promise<IPlayerSummonView> {
  const link = await findLink(slug, id);
  const changes = readChanges(body, EDITABLE);
  const { formId, category } = changes;
  if (formId !== undefined || category !== undefined) {
    const summon = await SummonModel.findById(link.summonId)
      .select('forms categories')
      .lean();
    if (!summon) throw new PlayerSummonError('Espécie não encontrada.', 404);
    if (formId !== undefined) requireForm(summon, formId);
    if (category !== undefined) requireUse(summon, category);
  }

  const set: Record<string, string> = { updatedBy: username };
  const unset: Record<string, 1> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (value) set[key] = value;
    else unset[key] = 1;
  }
  const updated = await PlayerSummonModel.findOneAndUpdate(
    { _id: link._id },
    { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { returnDocument: 'after' }
  ).lean<ILinkDoc>();
  if (!updated) throw new PlayerSummonError('Vínculo não encontrado', 404);

  if (link.image && link.image !== updated.image) {
    await deleteUnreferencedImages(uploadedImageIds([link.image]));
  }
  return viewOf(updated);
}

export async function unlinkPlayerSummon(slug: string, id: string) {
  const link = await findLink(slug, id);
  await PlayerSummonModel.deleteOne({ _id: link._id });
  await deleteUnreferencedImages(uploadedImageIds([link.image]));
}

/** Called once the sheet is confirmed gone. */
export async function removeSummonsOfPlayer(playerId: unknown) {
  const filter = { playerId: playerId as Types.ObjectId };
  const links = await PlayerSummonModel.find(filter)
    .select('image')
    .lean<ILinkDoc[]>();
  if (!links.length) return;
  await PlayerSummonModel.deleteMany(filter);
  await deleteUnreferencedImages(
    uploadedImageIds(links.map((link) => link.image))
  );
}
