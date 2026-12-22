import type { Document, Types } from 'mongoose';

/** O que o admin fez sobre a aventura. */
export type AdventureLogAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'reopen'
  | 'addParticipant'
  | 'removeParticipant'
  | 'addWatcher'
  | 'removeWatcher'
  | 'retryXp'
  | 'ledgerAdd'
  | 'ledgerEdit'
  | 'ledgerDelete'
  | 'finish';

/** Por onde a ação entrou: o app ou o quadro [aventura] no fórum. */
export type AdventureLogVia = 'app' | 'embed';

export interface IAdventureLogChange {
  field: string;
  before?: unknown;
  after?: unknown;
}

/**
 * Uma linha do log de auditoria das ações do admin sobre aventuras. Só
 * inclusão. `at` é o carimbo (sem timestamps do mongoose).
 */
export interface IAdventureLog extends Document {
  adventureId: Types.ObjectId;
  forumTopicId: number;
  action: AdventureLogAction;
  via: AdventureLogVia;
  byUsername?: string;
  byForumUserId?: number;
  at: Date;
  changes?: IAdventureLogChange[];
  playerId?: Types.ObjectId;
  /** Cópia completa da aventura, só na exclusão. */
  snapshot?: unknown;
}
