import type { PortalBlockType } from '@/db/portal/portal';
import { resolveRef } from '@/lib/formSchema/eval';
import type { IFormSchema } from '@/lib/formSchema/types';
import charactersSchema from './characters';
import eventsSchema from './events';
import mapSchema from './map';
import newsSchema from './news';
import questsSchema from './quests';
import regionsSchema from './regions';
import stepsSchema from './steps';
import topicsSchema from './topics';

/** One JSON Schema per block type: the form of the block card. */
export const PORTAL_BLOCK_SCHEMAS: Record<PortalBlockType, IFormSchema> = {
  steps: stepsSchema,
  regions: regionsSchema,
  quests: questsSchema,
  news: newsSchema,
  characters: charactersSchema,
  events: eventsSchema,
  topics: topicsSchema,
  map: mapSchema,
};

/** Schema of one item of a list block (what the drawer edits). */
export function itemSchemaOf(type: PortalBlockType): IFormSchema | null {
  const schema = PORTAL_BLOCK_SCHEMAS[type];
  const items = schema.properties?.items?.items;
  const item = items ? resolveRef(schema, items) : null;
  return item?.type === 'object' ? item : null;
}
