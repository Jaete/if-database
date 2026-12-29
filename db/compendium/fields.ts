import { Schema } from 'mongoose';

export const COMPENDIUM_STATUSES = ['draft', 'published', 'archived'] as const;

/** Matches published records, including the ones with no status. */
export const LISTED = { status: { $nin: ['draft', 'archived'] } };

/** Without `default: undefined` mongoose writes an empty array everywhere. */
export const optionalList = (type: unknown) => ({
  type: [type],
  default: undefined,
});

// Nested shapes are validated by `lib/compendiumBatch.ts`.
export const compendiumFields = {
  status: { type: String, enum: COMPENDIUM_STATUSES },
  summary: String,
  activations: optionalList(Schema.Types.Mixed),
  activationMode: { type: String, enum: ['or', 'and'] },
  activationVariesBy: String,
  feature: Boolean,
  costs: optionalList(Schema.Types.Mixed),
  trigger: String,
  duration: String,
  range: String,
  limits: optionalList(Schema.Types.Mixed),
  limitNote: String,
  concentration: Boolean,
  values: optionalList(Schema.Types.Mixed),
};
