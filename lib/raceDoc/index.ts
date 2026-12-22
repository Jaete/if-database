export { buildRaceDoc, DEFAULT_IMAGE_FOCUS } from './build';
export {
  CREATION_CHOICE,
  choicesFromTables,
  patchTraits,
  type IChoiceOption,
  type IProfileChoices,
  type IRaceChoices,
  type ITraitPatch,
} from './choices';
export { RACE_DOC_GUIDE, RACE_DOC_TEMPLATE } from './template';
export {
  isReservedRaceSlug,
  RACE_DOC_LIMITS,
  RESERVED_RACE_SLUGS,
  reservedSlugMessage,
  slugify,
} from './text';
export type {
  IArtEntry,
  IRaceDocImage,
  IRaceDocIssue,
  IRaceDocOptions,
  IRaceDocResult,
  TRaceDocData,
} from './types';
export {
  isConvertibleUrl,
  isStoredArt,
  parseArtWhere,
  type TArtTarget,
} from './art';
export {
  diffRaces,
  findAffected,
  reasonOf,
  removedItems,
  removedTraits,
  type IAffectedSheet,
  type IListDiff,
  type IRaceDiff,
  type IRemovedItem,
  type IRemovedTrait,
  type ISheetRef,
  type TRaceShape,
} from './diff';
export { textDiff, type ITextDiffPart } from './textDiff';
export {
  buildReview,
  traitTable,
  type IRaceReview,
  type IReviewGroup,
  type IReviewItem,
  type IReviewTable,
  type TReviewState,
  type TReviewValue,
} from './review';
