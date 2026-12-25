import mongoose, { Types, type ClientSession } from 'mongoose';
import ItemModel from '../db/items/items';
import PlayerModel from '../db/players/players';
import PlayerEventModel from '../db/playerProgress/playerEvents';
import { PURCHASE_INDEX } from '../db/playerProgress/schema';
import type { IPlayerEvent } from '../db/playerProgress/playerProgress';
import {
  addToInventory,
  MAX_LINES,
  MAX_QTY,
  readInventory,
} from '../lib/sheetItems';
import { cleanLocation, unlocksShop } from '../lib/sheetLocation';
import {
  priceCart,
  PurchaseError,
  type IPurchaseLine,
  type IPurchaseRequest,
  type IShopItem,
} from '../lib/sheetPurchase';
import { loadSnapshots } from './sheetEquipment';
import { recordAudit } from './sheetAudit';

export interface IBuyer {
  username: string;
  forumUserId: number;
  role?: string;
}

export interface IPurchaseReceipt {
  requestId: string;
  items: Omit<IPurchaseLine, 'subtotal'>[];
  total: number;
  gilBefore: number;
  gilAfter: number;
  location: string;
  at: string;
}

export interface IPurchaseResult {
  purchase: IPurchaseReceipt;
  /** This request had already been done: nothing was charged now. */
  replayed: boolean;
}

type Doc = Record<string, unknown>;

let indexReady: Promise<unknown> | null = null;
/** The unique index must exist before the first purchase is written. */
function ensurePurchaseIndex() {
  indexReady ??= PlayerEventModel.collection
    .createIndex(PURCHASE_INDEX.keys, PURCHASE_INDEX.options)
    .catch((error) => {
      indexReady = null;
      throw error;
    });
  return indexReady;
}

const receiptOf = (event: IPlayerEvent): IPurchaseReceipt => ({
  requestId: String(event.requestId),
  items: (event.items ?? []).map((i) => ({
    itemId: String(i.itemId),
    name: i.name,
    qty: i.qty,
    packs: Number(i.packs),
    price: Number(i.price),
  })),
  total: Number(event.total),
  gilBefore: Number(event.gilBefore),
  gilAfter: Number(event.gilAfter),
  location: String(event.location ?? ''),
  at: new Date(event.at).toISOString(),
});

interface IDone extends IPurchaseResult {
  /** The raw sheet around the write, for the audit (absent on a replay). */
  audit?: { before: Doc; after: Doc | null; reason: string };
}

const cartKey = (cart: readonly { itemId?: unknown; packs?: unknown }[]) =>
  cart
    .map((l) => `${String(l.itemId)}:${Number(l.packs)}`)
    .sort()
    .join('|');

/** A repeated `requestId` is a retry only if it asks for the same cart. */
function replayOf(event: IPlayerEvent, request: IPurchaseRequest): IDone {
  if (cartKey(event.items ?? []) !== cartKey(request.items)) {
    throw new PurchaseError(
      'request-reused',
      'A compra anterior já foi feita. Confira o histórico antes de comprar de novo.'
    );
  }
  return { purchase: receiptOf(event), replayed: true };
}

/** Everything read and written here shares the transaction of `session`. */
async function buyInTransaction(
  playerId: string,
  request: IPurchaseRequest,
  buyer: IBuyer,
  session: ClientSession
): Promise<IDone> {
  const sheet = await PlayerModel.findById(playerId)
    .session(session)
    .lean<Doc>();
  if (!sheet) {
    throw new PurchaseError('not-found', 'Ficha não encontrada.', 404);
  }
  if (sheet.ownerForumUserId !== buyer.forumUserId) {
    throw new PurchaseError(
      'not-owner',
      'Só o dono da ficha pode comprar.',
      403
    );
  }
  const done = await PlayerEventModel.findOne({
    playerId,
    requestId: request.requestId,
  })
    .session(session)
    .lean<IPlayerEvent>();
  if (done) return replayOf(done, request);

  if (sheet.status && sheet.status !== 'approved') {
    throw new PurchaseError(
      'sheet-not-approved',
      'A ficha ainda não foi aprovada.'
    );
  }
  if (!unlocksShop(sheet.location)) {
    throw new PurchaseError(
      'not-in-shop',
      'A ficha não está mais no lugar da loja.'
    );
  }

  const ids = request.items.map((i) => i.itemId);
  const items = await ItemModel.find({ _id: { $in: ids } })
    .select('name kind price offShop packSize')
    .session(session)
    .lean<(IShopItem & { _id: unknown })[]>();
  const { lines, total } = priceCart(
    request.items,
    new Map(items.map((i) => [String(i._id), i]))
  );
  if (total !== request.expectedTotal) {
    throw new PurchaseError(
      'price-changed',
      'Os preços mudaram. Confira o total e compre de novo.',
      409,
      {
        total,
        prices: lines.map((l) => ({ itemId: l.itemId, price: l.price })),
      }
    );
  }

  const equipment = (sheet.equipment ?? {}) as Doc;
  const gilBefore = Number(equipment.gil) || 0;
  if (gilBefore < total) {
    throw new PurchaseError('insufficient-gil', 'Gil insuficiente.', 409, {
      total,
      gil: gilBefore,
    });
  }
  const gilAfter = gilBefore - total;

  const snapshots = await loadSnapshots(ids, session);
  let inventory = readInventory(equipment.inventory);
  for (const line of lines) {
    inventory = addToInventory(inventory, {
      itemId: line.itemId,
      snapshot: snapshots.get(line.itemId)!,
      qty: line.qty,
    });
  }
  if (inventory.length > MAX_LINES) {
    throw new PurchaseError(
      'inventory-full',
      `A mochila está cheia (máximo de ${MAX_LINES} itens diferentes).`
    );
  }
  if (inventory.some((l) => l.qty > MAX_QTY)) {
    throw new PurchaseError(
      'quantity-limit',
      `Passaria do limite de ${MAX_QTY} unidades de um mesmo item.`
    );
  }

  // One write: the debit and the delivery, on exactly what was read above.
  const written = await PlayerModel.updateOne(
    {
      _id: playerId,
      ownerForumUserId: buyer.forumUserId,
      location: String(sheet.location),
      'equipment.gil': Number(equipment.gil),
      ...(sheet.updatedAt ? { updatedAt: sheet.updatedAt as Date } : {}),
    },
    {
      $set: {
        'equipment.inventory': inventory,
        'equipment.gil': gilAfter,
      },
    },
    { session }
  );
  if (written.matchedCount === 0) {
    throw new PurchaseError(
      'sheet-changed',
      'A ficha mudou. Confira e tente de novo.'
    );
  }

  const location = cleanLocation(sheet.location);
  const reason = `Compra em ${location}: ${lines
    .map((l) => `${l.qty}× ${l.name}`)
    .join(', ')}`.slice(0, 300);
  const event: IPlayerEvent = {
    playerId: new Types.ObjectId(playerId),
    kind: 'purchase',
    requestId: request.requestId,
    reason,
    items: lines.map((l) => ({
      itemId: new Types.ObjectId(l.itemId),
      name: l.name,
      qty: l.qty,
      packs: l.packs,
      price: l.price,
    })),
    gil: -total,
    total,
    gilBefore,
    gilAfter,
    location,
    byUsername: buyer.username,
    byForumUserId: buyer.forumUserId,
    at: new Date(),
  };
  await PlayerEventModel.create([event], { session });

  const after = await PlayerModel.findById(playerId)
    .session(session)
    .lean<Doc>();
  return {
    purchase: receiptOf(event),
    replayed: false,
    audit: { before: sheet, after, reason },
  };
}

/**
 * The owner buys from the shop straight into the sheet. All or nothing: debit,
 * delivery and history event commit together, once per `requestId`.
 * The caller resolved who is asking; ownership is checked again here.
 */
export async function purchaseItems(
  playerId: string,
  request: IPurchaseRequest,
  buyer: IBuyer
): Promise<IPurchaseResult> {
  if (!/^[0-9a-f]{24}$/i.test(playerId)) {
    throw new PurchaseError('not-found', 'Ficha não encontrada.', 404);
  }
  await ensurePurchaseIndex();

  const session = await mongoose.startSession();
  let done: IDone | undefined;
  try {
    // Retried by the driver on a write conflict: the second of two
    // simultaneous purchases rereads the gil the first one left.
    await session.withTransaction(
      async () => {
        done = await buyInTransaction(playerId, request, buyer, session);
      },
      {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
      }
    );
  } catch (error) {
    // Lost the unique index to the same `requestId`: answer from what won.
    if ((error as { code?: unknown }).code !== 11000) throw error;
    const winner = await PlayerEventModel.findOne({
      playerId,
      requestId: request.requestId,
    }).lean<IPlayerEvent>();
    if (!winner) throw error;
    done = replayOf(winner, request);
  } finally {
    await session.endSession();
  }
  const { purchase, replayed, audit } = done!;

  if (audit) {
    await recordAudit(
      playerId,
      audit.before,
      audit.after,
      { ...buyer, isOwner: true, isStaff: false },
      'shop-purchase',
      { reason: audit.reason, force: true }
    );
  }
  return { purchase, replayed };
}
