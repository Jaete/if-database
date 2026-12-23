import { model, models, type Model } from 'mongoose';
import type ICrossEvolutionDoc from './crossEvolution.d';
import CrossEvolutionSchema from './schema';

const CrossEvolution: Model<ICrossEvolutionDoc> =
  (models.CrossEvolution as Model<ICrossEvolutionDoc>) ||
  model<ICrossEvolutionDoc>('CrossEvolution', CrossEvolutionSchema);

export default CrossEvolution;
