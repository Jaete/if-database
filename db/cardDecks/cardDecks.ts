import { model, models, type Model } from 'mongoose';
import type ICardDeck from './cardDeck';
import CardDeckSchema from './schema';

const CardDeckModel: Model<ICardDeck> =
  models.CardDeck || model<ICardDeck>('CardDeck', CardDeckSchema);

export default CardDeckModel;
