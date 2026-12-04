import type { ReactNode } from 'react';
import type { IPortalBlock, PortalBlockType } from '@/db/portal/portal';
import { PORTAL_BLOCK_ITEMS, PORTAL_HOME_COUNTS } from '@/lib/portalLimits';
import {
  ForkIcon,
  ListIcon,
  MapIcon,
  ScrollIcon,
  ShieldIcon,
  SwordIcon,
  TableIcon,
  UserIcon,
} from '../Icons';

/** One icon per block type (tree, cards, picker). */
export const BLOCK_ICONS: Record<PortalBlockType, ReactNode> = {
  steps: <ForkIcon />,
  regions: <ShieldIcon />,
  quests: <SwordIcon />,
  news: <ScrollIcon />,
  characters: <UserIcon />,
  events: <TableIcon />,
  topics: <ListIcon />,
  map: <MapIcon />,
};

export interface IItemCard {
  id: string;
  title: string;
  /** Second line: situation, date, role... */
  kicker: string;
  image: string;
  glyph: string;
}

/** Nouns of the items of each list block, for buttons and counters. */
export const ITEM_NOUNS: Record<
  Exclude<PortalBlockType, 'map'>,
  { one: string; many: string; feminine: boolean }
> = {
  steps: { one: 'passo', many: 'passos', feminine: false },
  regions: { one: 'região', many: 'regiões', feminine: true },
  quests: { one: 'aventura', many: 'aventuras', feminine: true },
  news: { one: 'notícia', many: 'notícias', feminine: true },
  characters: { one: 'personagem', many: 'personagens', feminine: false },
  events: { one: 'evento', many: 'eventos', feminine: false },
  topics: { one: 'postagem', many: 'postagens', feminine: true },
};

/** Max items of a list block (the same for every type). */
export const ITEMS_MAX = PORTAL_BLOCK_ITEMS.max;

/** How many items the home shows; the rest only in "Ver todas". */
export const homeCountOf = (type: PortalBlockType): number | null =>
  type === 'map' ? null : PORTAL_HOME_COUNTS[type];

/** The title the block shows on the home (its own heading). */
export function blockHeading(block: IPortalBlock): string {
  if (block.type === 'map') return block.title;
  if ('heading' in block) return block.heading.title;
  return block.title;
}

/** Summary of every item of a list block, for the cards of the center. */
export function itemCards(block: IPortalBlock): IItemCard[] {
  switch (block.type) {
    case 'steps':
      return block.items.map((item) => ({
        id: item.id,
        title: item.title,
        kicker: item.subtitle,
        image: item.image,
        glyph: item.symbol,
      }));
    case 'regions':
      return block.items.map((item) => ({
        id: item.id,
        title: item.title,
        kicker: item.subtitle,
        image: item.image,
        glyph: item.symbol,
      }));
    case 'quests':
      return block.items.map((item) => ({
        id: item.id,
        title: item.title,
        kicker: item.status,
        image: item.image,
        glyph: item.symbol,
      }));
    case 'news':
      return block.items.map((item) => ({
        id: item.id,
        title: item.title,
        kicker: item.date,
        image: item.image,
        glyph: '',
      }));
    case 'characters':
      return block.items.map((item) => ({
        id: item.id,
        title: item.title,
        kicker: item.role,
        image: item.image,
        glyph: item.symbol,
      }));
    case 'events':
      return block.items.map((item) => ({
        id: item.id,
        title: item.title,
        kicker: [item.day, item.month].filter(Boolean).join(' '),
        image: item.image,
        glyph: '',
      }));
    case 'topics':
      return block.items.map((item) => ({
        id: item.id,
        title: item.title,
        kicker: item.label || item.category,
        image: '',
        glyph: item.icon,
      }));
    case 'map':
      return [];
  }
}

/** Prefix of the ids of new items (`quest-ab12cd`), per list block. */
export const ITEM_ID_PREFIX: Record<Exclude<PortalBlockType, 'map'>, string> = {
  steps: 'step',
  regions: 'region',
  quests: 'quest',
  news: 'news',
  characters: 'char',
  events: 'event',
  topics: 'topic',
};
