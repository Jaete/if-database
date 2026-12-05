import type { ReactNode } from 'react';
import type { IPortalBlock, PortalBlockType } from '@/db/portal/portal';
import { PORTAL_HOME_COUNTS } from '@/lib/portalLimits';
import {
  ForkIcon,
  ListIcon,
  MapIcon,
  ScrollIcon,
  ShieldIcon,
  SpotlightIcon,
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
  spotlight: <SpotlightIcon />,
  // Placeholder until the designer picks the icon (F3).
  online: <UserIcon />,
};

export interface IItemCard {
  id: string;
  title: string;
  /** Second line: situation, date, role... */
  kicker: string;
  image: string;
  glyph: string;
}

/** How many items the home shows; the rest only in "Ver todas". */
export const homeCountOf = (type: PortalBlockType): number | null =>
  type === 'map' || type === 'spotlight' || type === 'online'
    ? null
    : PORTAL_HOME_COUNTS[type];

/** The title the block shows on the home (its own heading). */
export function blockHeading(block: IPortalBlock): string {
  if (block.type === 'map') return block.title;
  if (block.type === 'spotlight') return block.plot.title || 'Mesa da trama';
  if (block.type === 'online') return block.heading.title;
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
        image: item.image ?? '',
        glyph: item.symbol,
      }));
    case 'news':
      return block.items.map((item) => ({
        id: item.id,
        title: item.title,
        kicker: item.date,
        image: item.image ?? '',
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
    case 'spotlight':
      return block.items.map((item) => ({
        id: item.id,
        title: item.alt || 'Anúncio',
        kicker: item.href ?? '',
        image: item.image,
        glyph: '◆',
      }));
    case 'map':
    case 'online':
      return [];
  }
}

/** Prefix of the ids of new items (`quest-ab12cd`), per list block. */
export const ITEM_ID_PREFIX: Record<
  Exclude<PortalBlockType, 'map' | 'online'>,
  string
> = {
  spotlight: 'slide',
  steps: 'step',
  regions: 'region',
  quests: 'quest',
  news: 'news',
  characters: 'char',
  events: 'event',
  topics: 'topic',
};
