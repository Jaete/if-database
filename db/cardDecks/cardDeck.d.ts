import type { Document, Types } from 'mongoose';

export interface ICardDeckEntry {
  cardId: string;
  count: number;
}

/** The one deck of an account. May be an unfinished draft. */
export default interface ICardDeck extends Document {
  /** `users._id`, not the username: forum accounts get renamed. */
  userId: Types.ObjectId;
  cards: ICardDeckEntry[];
  createdAt: Date;
  updatedAt: Date;
}
