import { Types } from 'mongoose';
import Adventure from '../db/adventures/adventures';
import ItemModel from '../db/items/items';
import type {
  IAdventure,
  IAdventureLedgerEntry,
} from '../db/adventures/adventure';
import type { IAdventureLogChange } from '../db/adventureLogs/adventureLog';
import { LEDGER_MAX, parseLedgerInput } from '../lib/adventureLedger';
import type { ILedgerInput } from '../lib/adventureLedger';
import {
  AdventureError,
  loadSheets,
  requireAdventure,
  requireEditor,
  toLedgerView,
  APPROVED,
} from './adventure.service';
import type { IAdventureActor, ILedgerEntryView } from './adventure.service';
import PlayerModel from '../db/players/players';
import { recordAdventureLog } from './adventureLog.service';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const STALE = 'O lançamento mudou ou já foi consolidado. Recarregue.';

export const parseEntryId = (raw: string): Types.ObjectId | null =>
  OBJECT_ID.test(raw) ? new Types.ObjectId(raw) : null;

/** Public ledger of a topic's adventure (live sheet names, no errors). */
export async function listLedger(topicId: number): Promise<ILedgerEntryView[]> {
  const adv = await requireAdventure(topicId);
  const sheets = await loadSheets(
    (adv.ledger ?? []).flatMap((e) => e.recipients.map((r) => r.playerId))
  );
  return toLedgerView(adv.ledger, sheets);
}

function requireActive(adv: IAdventure) {
  if (adv.status !== 'active') {
    throw new AdventureError('Esta aventura já foi finalizada.', 409);
  }
}

/**
 * Validates the recipients (group members, never the actor's or narrator's own
 * sheet) and the items against the catalog; returns the recipients ready to
 * store, with item names taken from the catalog.
 */
async function buildRecipients(
  adv: IAdventure,
  actor: IAdventureActor,
  input: ILedgerInput
) {
  const members = new Set(adv.participants.map((p) => String(p.playerId)));
  const ids = input.recipients.map((r) => r.playerId);
  if (ids.some((id) => !members.has(id))) {
    throw new AdventureError('Só quem está no grupo pode receber.', 400);
  }
  const sheets = await PlayerModel.find({ _id: { $in: ids }, ...APPROVED })
    .select('ownerForumUserId')
    .lean<{ _id: Types.ObjectId; ownerForumUserId?: number }[]>();
  if (sheets.length !== ids.length) {
    throw new AdventureError('Há uma ficha que não está mais disponível.', 400);
  }
  for (const s of sheets) {
    if (
      typeof s.ownerForumUserId === 'number' &&
      (s.ownerForumUserId === actor.forumUserId ||
        s.ownerForumUserId === adv.narratorForumUserId)
    ) {
      throw new AdventureError(
        'O narrador não pode lançar para a própria ficha.',
        403
      );
    }
  }

  const itemIds = [
    ...new Set(
      input.recipients.flatMap((r) => (r.items ?? []).map((i) => i.itemId))
    ),
  ];
  const catalog = new Map<string, string>();
  if (itemIds.length) {
    const docs = await ItemModel.find({ _id: { $in: itemIds } })
      .select('name kind offShop')
      .lean<
        { _id: Types.ObjectId; name: string; kind: string; offShop?: boolean }[]
      >();
    for (const d of docs) {
      if (d.offShop === true || d.kind === 'service') continue;
      catalog.set(String(d._id), d.name);
    }
    if (itemIds.some((id) => !catalog.has(id))) {
      throw new AdventureError(
        'Há um item que não existe no catálogo ou não pode ser entregue.',
        400
      );
    }
  }
  return input.recipients.map((r) => ({
    playerId: new Types.ObjectId(r.playerId),
    ...(r.xp !== undefined ? { xp: r.xp } : {}),
    ...(r.gil !== undefined ? { gil: r.gil } : {}),
    ...(r.items?.length
      ? {
          items: r.items.map((i) => ({
            itemId: new Types.ObjectId(i.itemId),
            name: catalog.get(i.itemId) as string,
            qty: i.qty,
          })),
        }
      : {}),
  }));
}

const plain = (e: Partial<IAdventureLedgerEntry>) => ({
  kind: e.kind,
  reason: e.reason ?? null,
  forumPostId: e.forumPostId ?? null,
  recipients: (e.recipients ?? []).map((r) => ({
    playerId: String(r.playerId),
    ...(r.xp !== undefined ? { xp: r.xp } : {}),
    ...(r.gil !== undefined ? { gil: r.gil } : {}),
    ...(r.items?.length
      ? {
          items: r.items.map((i) => ({
            itemId: String(i.itemId),
            name: i.name,
            qty: i.qty,
          })),
        }
      : {}),
  })),
});

function writeLog(
  action: 'ledgerAdd' | 'ledgerEdit' | 'ledgerDelete',
  adv: IAdventure,
  actor: IAdventureActor,
  changes: IAdventureLogChange[]
) {
  return recordAdventureLog({
    adventureId: adv._id as Types.ObjectId,
    forumTopicId: adv.forumTopicId,
    action,
    via: 'embed',
    byUsername: actor.username,
    byForumUserId: actor.forumUserId,
    changes,
  });
}

async function view(topicId: number, id: Types.ObjectId) {
  const entry = (await listLedger(topicId)).find((e) => e.id === String(id));
  return entry as ILedgerEntryView;
}

function parseOrThrow(raw: unknown) {
  const parsed = parseLedgerInput(raw);
  if (!parsed.ok) throw new AdventureError(parsed.error, 400);
  return parsed.value;
}

export async function createLedgerEntry(
  topicId: number,
  actor: IAdventureActor | null,
  rawInput: unknown,
  { forumPostId }: { forumPostId?: unknown }
): Promise<ILedgerEntryView> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  requireActive(adv);
  const input = parseOrThrow(rawInput);
  if (
    typeof forumPostId !== 'number' ||
    !Number.isSafeInteger(forumPostId) ||
    forumPostId < 1
  ) {
    throw new AdventureError('Mensagem do fórum inválida.', 400);
  }
  const recipients = await buildRecipients(adv, actor!, input);
  const entry = {
    _id: new Types.ObjectId(),
    kind: input.kind,
    recipients,
    ...(input.reason ? { reason: input.reason } : {}),
    forumPostId,
    status: 'open' as const,
    rev: 1,
    createdAt: new Date(),
    createdByForumUserId: actor!.forumUserId,
    createdByUsername: actor!.username,
  };
  const res = await Adventure.updateOne(
    {
      _id: adv._id,
      status: 'active',
      // Every recipient must still be in the group when this lands.
      ...(recipients.length
        ? {
            'participants.playerId': {
              $all: recipients.map((r) => r.playerId),
            },
          }
        : {}),
      [`ledger.${LEDGER_MAX - 1}`]: { $exists: false },
    },
    { $push: { ledger: entry } }
  );
  if (res.matchedCount === 0) {
    const now = await requireAdventure(topicId);
    requireActive(now);
    if ((now.ledger ?? []).length >= LEDGER_MAX) {
      throw new AdventureError(
        `A aventura já tem o máximo de ${LEDGER_MAX} lançamentos.`,
        409
      );
    }
    throw new AdventureError('O grupo mudou. Recarregue.', 409);
  }
  await writeLog('ledgerAdd', adv, actor!, [
    { field: 'ledger', after: { id: String(entry._id), ...plain(entry) } },
  ]);
  return view(topicId, entry._id);
}

async function findOpenEntry(
  adv: IAdventure,
  entryId: Types.ObjectId,
  rev: unknown
) {
  const entry = (adv.ledger ?? []).find(
    (e) => String(e._id) === String(entryId)
  );
  if (!entry) throw new AdventureError('Lançamento não encontrado.', 404);
  if (entry.status !== 'open' || typeof rev !== 'number' || entry.rev !== rev) {
    throw new AdventureError(STALE, 409);
  }
  return entry;
}

const entryFilter = (
  adv: IAdventure,
  entryId: Types.ObjectId,
  rev: number
) => ({
  _id: adv._id,
  status: 'active' as const,
  ledger: { $elemMatch: { _id: entryId, status: 'open' as const, rev } },
});

export async function updateLedgerEntry(
  topicId: number,
  entryId: Types.ObjectId,
  actor: IAdventureActor | null,
  rawInput: unknown,
  rev: unknown
): Promise<ILedgerEntryView> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  requireActive(adv);
  const before = await findOpenEntry(adv, entryId, rev);
  const input = parseOrThrow(rawInput);
  if (input.kind !== before.kind) {
    throw new AdventureError('Não dá para mudar o tipo do lançamento.', 400);
  }
  const recipients = await buildRecipients(adv, actor!, input);
  const res = await Adventure.updateOne(
    {
      ...entryFilter(adv, entryId, before.rev),
      ...(recipients.length
        ? {
            'participants.playerId': {
              $all: recipients.map((r) => r.playerId),
            },
          }
        : {}),
    },
    {
      $set: {
        'ledger.$[e].recipients': recipients,
        'ledger.$[e].updatedAt': new Date(),
        'ledger.$[e].updatedByForumUserId': actor!.forumUserId,
        ...(input.reason ? { 'ledger.$[e].reason': input.reason } : {}),
      },
      $inc: { 'ledger.$[e].rev': 1 },
      ...(input.reason ? {} : { $unset: { 'ledger.$[e].reason': '' } }),
    },
    // arrayFilters, not `$`: the filter also matches `participants`, and a
    // positional operator would then take the wrong array's index.
    {
      arrayFilters: [
        { 'e._id': entryId, 'e.status': 'open', 'e.rev': before.rev },
      ],
    }
  );
  if (res.matchedCount === 0) throw new AdventureError(STALE, 409);
  await writeLog('ledgerEdit', adv, actor!, [
    {
      field: 'ledger',
      before: { id: String(entryId), ...plain(before) },
      after: {
        id: String(entryId),
        ...plain({
          kind: before.kind,
          forumPostId: before.forumPostId,
          reason: input.reason,
          recipients,
        }),
      },
    },
  ]);
  return view(topicId, entryId);
}

export async function deleteLedgerEntry(
  topicId: number,
  entryId: Types.ObjectId,
  actor: IAdventureActor | null,
  rev: unknown
): Promise<{ deleted: true }> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  requireActive(adv);
  const before = await findOpenEntry(adv, entryId, rev);
  const res = await Adventure.updateOne(entryFilter(adv, entryId, before.rev), {
    $pull: { ledger: { _id: entryId } },
  });
  if (res.matchedCount === 0) throw new AdventureError(STALE, 409);
  await writeLog('ledgerDelete', adv, actor!, [
    { field: 'ledger', before: { id: String(entryId), ...plain(before) } },
  ]);
  return { deleted: true };
}
