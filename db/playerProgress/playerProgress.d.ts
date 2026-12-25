import type { Types } from 'mongoose';

/** Uma linha do recibo de XP: a fonte e quanto ela valeu. */
export interface IXpLine {
  line: string;
  value: number;
}

export type PlayerEventKind =
  | 'grant'
  | 'correction'
  | 'seal'
  | 'reopen'
  | 'edit'
  | 'create'
  | 'submit'
  | 'approve'
  | 'return'
  | 'loot'
  | 'purchase';

/**
 * O histórico da ficha: só inclusão. Uma correção é um lançamento novo
 * (negativo ou estorno) com motivo, nunca uma edição do antigo.
 */
export interface IPlayerEvent {
  playerId: Types.ObjectId;
  kind: PlayerEventKind;
  /** XP do lançamento; ausente em reabertura, edição e selo. */
  amount?: number;
  reason: string;
  lines?: IXpLine[];
  /** Items delivered by a 'loot' or 'purchase' event. */
  items?: {
    itemId: Types.ObjectId;
    name: string;
    qty: number;
    /** 'purchase' only: packs bought and price of one pack. */
    packs?: number;
    price?: number;
  }[];
  /** Change in the sheet's gil: positive for 'loot', negative for 'purchase'. */
  gil?: number;
  /** 'purchase' only, from here to `location`. */
  requestId?: string;
  total?: number;
  gilBefore?: number;
  gilAfter?: number;
  location?: string;
  /** Concessão que este lançamento estorna. */
  reversalOf?: Types.ObjectId;
  /** Nível a que o lançamento se refere (selo, reabertura, edição). */
  level?: number;
  /** Nível alcançado depois da concessão, para o rótulo "→ nível 8". */
  earnedAfter?: number;
  /** Adventure that originated an XP grant (idempotency of its retry). */
  adventureId?: Types.ObjectId;
  byUsername: string;
  byForumUserId: number;
  at: Date;
}

/** A rolagem de vida, gravada no servidor no instante em que acontece. */
export interface IHpRoll {
  rollId: string;
  playerId: Types.ObjectId;
  level: number;
  die: number;
  result: number;
  byUsername: string;
  byForumUserId: number;
  at: Date;
}

/**
 * Uma rolagem da criação, gravada no servidor no instante em que acontece.
 * `attributes` = 6×4d6 (24 dados); `gil` = o gil inicial. Uma por ficha e tipo.
 */
export interface ICreationRoll {
  rollId: string;
  playerId: Types.ObjectId;
  kind: 'attributes' | 'gil' | 'origin';
  /** Só na origem: o sexo com que se rolou e a cidade que saiu (slug). */
  sex?: 'F' | 'M';
  outcome?: string;
  /** Só no gil: a rolagem vale PARA esta classe. */
  classSlug?: string;
  /** Atributos: seis linhas de quatro dados. Gil: uma linha com os dados. */
  sets: number[][];
  /** Atributos: os seis totais (sem o menor dado). Gil: `[total]`. */
  sums: number[];
  formula?: string;
  byUsername: string;
  byForumUserId: number;
  at: Date;
}
