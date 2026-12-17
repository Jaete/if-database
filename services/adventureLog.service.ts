import type { Types } from 'mongoose';
import { connectDB } from '../lib/db';
import AdventureLog from '../db/adventureLogs/adventureLogs';
import type {
  AdventureLogAction,
  AdventureLogVia,
  IAdventureLogChange,
} from '../db/adventureLogs/adventureLog';

/** Uma entrada nova do log (o `at` cai no agora se não vier). */
export interface IAdventureLogInput {
  adventureId: Types.ObjectId | string;
  forumTopicId: number;
  action: AdventureLogAction;
  via: AdventureLogVia;
  byUsername?: string;
  byForumUserId?: number;
  at?: Date;
  changes?: IAdventureLogChange[];
  playerId?: Types.ObjectId | string;
  snapshot?: unknown;
}

/** A entrada como sai do banco: ids em string, datas em ISO. */
export interface IAdventureLogView {
  id: string;
  adventureId: string;
  forumTopicId: number;
  action: AdventureLogAction;
  via: AdventureLogVia;
  byUsername?: string;
  byForumUserId?: number;
  at: string;
  changes?: IAdventureLogChange[];
  playerId?: string;
}

/**
 * Grava uma entrada do log de aventuras. Nunca lança: falha vira log no
 * console (mensagem curta, sem dados pessoais) e a ação que a chamou segue.
 */
export async function recordAdventureLog(
  entry: IAdventureLogInput
): Promise<void> {
  try {
    await connectDB();
    await AdventureLog.create({
      ...entry,
      at: entry.at ?? new Date(),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : 'erro';
    console.error(`Adventure log: falha ao gravar (${reason}).`);
  }
}

/**
 * Histórico de uma aventura (pelo tópico do fórum), mais recente primeiro.
 * Só leitura.
 */
export async function listAdventureLogs(
  forumTopicId: number,
  limit = 50
): Promise<IAdventureLogView[]> {
  if (!Number.isInteger(forumTopicId)) return [];
  await connectDB();
  const rows = await AdventureLog.find({ forumTopicId })
    .sort({ at: -1 })
    .limit(limit)
    .lean();
  return rows.map((r) => ({
    id: String(r._id),
    adventureId: String(r.adventureId),
    forumTopicId: r.forumTopicId,
    action: r.action,
    via: r.via,
    ...(r.byUsername !== undefined ? { byUsername: r.byUsername } : {}),
    ...(r.byForumUserId !== undefined
      ? { byForumUserId: r.byForumUserId }
      : {}),
    at: new Date(r.at).toISOString(),
    ...(r.changes ? { changes: r.changes } : {}),
    ...(r.playerId ? { playerId: String(r.playerId) } : {}),
  }));
}
