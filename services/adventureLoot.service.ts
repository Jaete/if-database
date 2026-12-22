import { Types } from 'mongoose';
import PlayerModel from '../db/players/players';
import PlayerEventModel from '../db/playerProgress/playerEvents';
import { GIL_GRANT_MAX, ITEM_QTY_MAX } from '../lib/adventureLedger';
import {
  addToInventory,
  isService,
  readInventory,
  type IInventoryLine,
} from '../lib/sheetItems';
import { loadSnapshots } from './sheetEquipment';
import { rawSheet, recordAudit } from './sheetAudit';

/**
 * Delivers an adventure's loot (items + gil) to ONE participant's sheet. The
 * finish (T4) calls it once per participant; all-or-nothing per participant.
 * Same idempotency pattern as `withEvent` (services/levelUp.service.ts): the
 * event is written first and deleted if the sheet write fails, so a retry
 * never delivers twice and a failure never leaves a phantom event.
 * Known limitation (same as the XP grant): if the process dies between the
 * event create and the sheet write, a retry sees the event and marks the loot
 * granted without it having been delivered.
 */
export class LootError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'LootError';
    this.status = status;
  }
}

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const MAX_LINES = 300; // mirrors lib/sheetItems.ts (not exported there)
const MAX_QTY = 999_999;
const ATTEMPTS = 3;

export interface ILootInput {
  items: { itemId: string; name?: string; qty: number }[];
  gil: number;
  reason: string;
  adventureId: Types.ObjectId;
}

export interface ILootResult {
  gil: number;
  items: { itemId: string; name: string; qty: number }[];
}

type SheetRead = {
  _id: Types.ObjectId;
  name?: string;
  updatedAt?: Date;
  equipment?: { gil?: unknown; inventory?: unknown } | null;
};

const readSheet = (id: string) =>
  PlayerModel.findById(id).select('name equipment updatedAt').lean<SheetRead>();

export async function grantAdventureLoot(
  playerId: string,
  input: ILootInput,
  narrator: { username: string; forumUserId: number; role?: string }
): Promise<ILootResult> {
  // a. validation
  const reason = String(input.reason ?? '')
    .trim()
    .slice(0, 300);
  if (!reason) throw new LootError('Escreva o motivo.');
  const gil = Math.round(Number(input.gil) || 0);
  if (gil < 0 || gil > GIL_GRANT_MAX) {
    throw new LootError('Valor de gil fora do limite.');
  }
  const wanted: { itemId: string; name?: string; qty: number }[] = [];
  for (const raw of Array.isArray(input.items) ? input.items : []) {
    const qty = Number(raw?.qty);
    if (!OBJECT_ID.test(String(raw?.itemId ?? ''))) {
      throw new LootError('Item inválido.');
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > ITEM_QTY_MAX) {
      throw new LootError(
        `Quantidade de item fora do limite (1 a ${ITEM_QTY_MAX}).`
      );
    }
    wanted.push({ itemId: String(raw.itemId), name: raw.name, qty });
  }
  if (wanted.length === 0 && gil === 0) {
    throw new LootError('Nada a entregar: informe item ou gil.');
  }
  if (!OBJECT_ID.test(playerId)) {
    throw new LootError('Ficha não encontrada.', 404);
  }

  // c. snapshots: anything missing from the catalog aborts before any write
  const snapshots = await loadSnapshots(wanted.map((w) => w.itemId));
  const delivered: ILootResult['items'] = [];
  for (const w of wanted) {
    const snapshot = snapshots.get(w.itemId);
    if (!snapshot) {
      throw new LootError(
        `O item "${w.name ?? w.itemId}" saiu do catálogo.`,
        409
      );
    }
    if (isService(snapshot)) {
      throw new LootError(
        `"${snapshot.name}" é um serviço e não entra no inventário.`
      );
    }
    delivered.push({ itemId: w.itemId, name: snapshot.name, qty: w.qty });
  }

  const first = await readSheet(playerId);
  if (!first) throw new LootError('Ficha não encontrada.', 404);

  const text = [
    ...delivered.map((d) => `${d.qty}× ${d.name}`),
    ...(gil > 0 ? [`${gil} gil`] : []),
  ].join(', ');
  const eventReason = `${reason} — ${text}`.slice(0, 300);

  const auditBefore = await rawSheet(playerId);
  const event = await PlayerEventModel.create({
    playerId: first._id,
    kind: 'loot',
    reason: eventReason,
    items: delivered.map((d) => ({
      itemId: new Types.ObjectId(d.itemId),
      name: d.name,
      qty: d.qty,
    })),
    ...(gil > 0 ? { gil } : {}),
    adventureId: input.adventureId,
    byUsername: narrator.username,
    byForumUserId: narrator.forumUserId,
    at: new Date(),
  });

  try {
    let sheet: SheetRead | null = first;
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      if (!sheet) throw new LootError('Ficha não encontrada.', 404);
      const eq = sheet.equipment;
      let lines: IInventoryLine[] = readInventory(eq?.inventory);
      for (const w of wanted) {
        lines = addToInventory(lines, {
          itemId: w.itemId,
          snapshot: snapshots.get(w.itemId)!,
          qty: w.qty,
        });
      }
      if (lines.length > MAX_LINES) {
        throw new LootError(
          `A mochila da ficha "${first.name ?? playerId}" está cheia (máximo de ${MAX_LINES} itens diferentes). Libere espaço na ficha e use "Reenviar".`,
          409
        );
      }
      if (lines.some((l) => l.qty > MAX_QTY)) {
        throw new LootError(
          `A ficha "${first.name ?? playerId}" passaria do limite de ${MAX_QTY} unidades de um mesmo item. Libere espaço na ficha e use "Reenviar".`,
          409
        );
      }
      const newGil = (Number(eq?.gil) || 0) + gil;
      const guard = sheet.updatedAt ? { updatedAt: sheet.updatedAt } : {};
      // `equipment` null/absent: `$set` inside it would fail, so write it whole.
      const update =
        eq && typeof eq === 'object'
          ? {
              $set: {
                'equipment.inventory': lines,
                ...(gil > 0 ? { 'equipment.gil': newGil } : {}),
              },
            }
          : {
              $set: {
                equipment: { inventory: lines, ...(gil > 0 ? { gil } : {}) },
              },
            };
      const res = await PlayerModel.updateOne(
        { _id: first._id, ...guard },
        update
      );
      if (res.matchedCount > 0) {
        sheet = null;
        break;
      }
      // Version moved (or sheet deleted): reread and try again.
      sheet = await readSheet(playerId);
    }
    if (sheet !== null) {
      throw new LootError('A ficha mudou. Tente de novo.', 409);
    }
  } catch (error) {
    await PlayerEventModel.deleteOne({ _id: event._id }).catch((e) =>
      console.error('grantAdventureLoot: could not remove event:', e)
    );
    throw error;
  }

  // From here the sheet HAS changed: the event stays, audit failure is logged.
  try {
    await recordAudit(
      first._id,
      auditBefore,
      () => rawSheet(first._id),
      {
        username: narrator.username,
        forumUserId: narrator.forumUserId,
        role: narrator.role,
        isOwner: false,
        isStaff: false,
      },
      'adventure-loot',
      { reason: eventReason, force: true }
    );
  } catch (error) {
    console.error('grantAdventureLoot: audit failed (delivery kept):', error);
  }
  return { gil, items: delivered };
}

/**
 * Reconciliation for a retry: was a loot event of this adventure already
 * written for this sheet since `since`? Then the delivery happened.
 */
export async function lootEventExists(
  playerId: string,
  adventureId: Types.ObjectId | string,
  since: Date
): Promise<boolean> {
  if (!OBJECT_ID.test(playerId)) return false;
  const found = await PlayerEventModel.exists({
    playerId,
    adventureId,
    kind: 'loot',
    at: { $gte: new Date(since) },
  });
  return !!found;
}
