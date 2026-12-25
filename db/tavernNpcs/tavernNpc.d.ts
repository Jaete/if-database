import type { Document } from 'mongoose';
import type { TDiceStyle } from '../../lib/diceGame/rules';

/** What any player may see about an NPC. */
export interface ITavernNpcProfile {
  slug: string;
  name: string;
  /** One short line of personality, shown to players (pt-BR). */
  personality: string;
  /** Image path under /public. */
  portrait?: string;
  /** A slug of `TAVERN_CITIES` (lib/tavern/cities). */
  city: string;
  /** Slugs of `TAVERN_GAMES` (lib/tavernGames). */
  games: string[];
  /** 1 (weakest) to 5. */
  strength: number;
  styleLabel: string;
  /** How it takes risks at dice; the house way when absent. */
  diceStyle?: TDiceStyle;
  minBet: number;
  maxBet: number;
}

/** Shared by all players. Only the wallet service may change it. */
export interface ITavernNpcWallet {
  gil: number;
  /** Gil held by matches still being played. */
  reserved: number;
  /** While in the future, the NPC is broke and away. */
  brokeUntil: Date | null;
}

export default interface ITavernNpc
  extends Document, ITavernNpcProfile, ITavernNpcWallet {
  /** Wallet the NPC returns with. */
  baseGil: number;
  cooldownHours: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}
