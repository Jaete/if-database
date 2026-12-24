import { Schema } from 'mongoose';
import type ICardDeck from './cardDeck';

const CardDeckSchema = new Schema<ICardDeck>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true },
    cards: [
      {
        _id: false,
        cardId: { type: String, required: true },
        count: { type: Number, required: true },
      },
    ],
  },
  { timestamps: true, collection: 'cardDecks' }
);

export default CardDeckSchema;
