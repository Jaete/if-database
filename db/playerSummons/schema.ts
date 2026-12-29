import { Schema } from 'mongoose';
import type { IPlayerSummonDoc } from './playerSummon';

const PlayerSummonSchema = new Schema<IPlayerSummonDoc>(
  {
    playerId: { type: Schema.Types.ObjectId, required: true, index: true },
    summonId: { type: Schema.Types.ObjectId, required: true, index: true },
    name: String,
    formId: { type: String, required: true },
    image: String,
    category: { type: String, enum: ['summon', 'animal'] },
    training: String,
    raising: String,
    caretaker: String,
    notes: String,
    createdBy: { type: String, required: true },
    updatedBy: String,
  },
  { timestamps: true, versionKey: false }
);

PlayerSummonSchema.set('collection', 'playersummons');

export default PlayerSummonSchema;
