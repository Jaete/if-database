import { model, models, type Model } from 'mongoose';
import type { IQuestion } from './question';
import { QuestionSchema } from './schema';

const Question: Model<IQuestion> =
  (models.Question as Model<IQuestion>) ||
  model<IQuestion>('Question', QuestionSchema);

export default Question;
