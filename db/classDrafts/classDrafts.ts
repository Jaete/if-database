import { models, model } from 'mongoose';
import type IClassDraft from './classDraft.d';
import ClassDraftSchema from './schema';

const ClassDraftModel =
  models.ClassDraft || model<IClassDraft>('ClassDraft', ClassDraftSchema);

export default ClassDraftModel;
