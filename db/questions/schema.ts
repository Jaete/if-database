import { Schema } from 'mongoose';
import type { IQuestion } from './question';

// Uma dúvida por documento, com a resposta junto. `body` e `table` guardam a
// árvore já validada (nunca HTML).
export const QuestionSchema = new Schema<IQuestion>(
  {
    key: { type: String, required: true, unique: true },
    sectionKey: { type: String, required: true },
    sectionTitle: { type: String, required: true },
    sectionGroup: {
      type: String,
      enum: ['project', 'narrator'],
      required: true,
    },
    sectionSubtitle: String,
    sectionOrder: { type: Number, required: true },
    classSlug: { type: String, default: null },
    kind: {
      type: String,
      enum: ['decide', 'missingText', 'verify'],
      required: true,
    },
    band: {
      type: String,
      enum: ['upTo10', 'above10', 'noLevel'],
      required: true,
    },
    alsoAbove10: { type: Boolean, default: false },
    title: { type: String, required: true },
    body: { type: Schema.Types.Mixed, default: [] },
    table: Schema.Types.Mixed,
    order: { type: Number, required: true },
    contentHash: { type: String, required: true },
    archived: { type: Boolean, default: false },
    answer: { type: String, default: '', maxlength: 4000 },
    status: {
      type: String,
      enum: ['open', 'answered', 'applied'],
      default: 'open',
    },
    answeredBy: String,
    answeredAt: Date,
    appliedBy: String,
    appliedAt: Date,
    statusChangedBy: String,
    statusChangedAt: Date,
    rev: { type: Number, default: 0 },
    history: [
      {
        _id: false,
        at: { type: Date, required: true },
        by: { type: String, required: true },
        via: { type: String, enum: ['web', 'cli', 'seed'], required: true },
        action: {
          type: String,
          enum: ['answer', 'status', 'content'],
          required: true,
        },
        from: String,
        to: String,
        answerBefore: String,
        note: String,
      },
    ],
  },
  { collection: 'questions', minimize: false }
);
QuestionSchema.index({ sectionOrder: 1, order: 1 });

export default QuestionSchema;
