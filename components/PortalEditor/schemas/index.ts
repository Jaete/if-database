import type { PortalBlockType } from '@/db/portal/portal';
import { resolveRef } from '@/lib/formSchema/eval';
import type { IFormSchema } from '@/lib/formSchema/types';
import charactersSchema from './characters';
import eventsSchema from './events';
import mapSchema from './map';
import newsSchema from './news';
import onlineSchema from './online';
import questsSchema from './quests';
import regionsSchema from './regions';
import spotlightSchema from './spotlight';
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
  spotlight: spotlightSchema,
  online: onlineSchema,
};

/** The `items` list of a block, as the card draws it (its title varies with the origin). */
export function itemsSchemaOf(type: PortalBlockType): IFormSchema | null {
  const schema = PORTAL_BLOCK_SCHEMAS[type];
  return (
    schema.properties?.items ??
    schema.else?.properties?.items ??
    schema.then?.properties?.items ??
    null
  );
}

/** Schema of one item of a list block (what the drawer edits). */
export function itemSchemaOf(type: PortalBlockType): IFormSchema | null {
  const schema = PORTAL_BLOCK_SCHEMAS[type];
  const items = itemsSchemaOf(type)?.items;
  const item = items ? resolveRef(schema, items) : null;
  return item?.type === 'object' ? item : null;
}
