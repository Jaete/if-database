import type {
  IPortalAction,
  IPortalBlock,
  IPortalContent,
  IPortalDetail,
  IPortalIndex,
  IPortalListBlock,
  IPortalRegionsBlock,
  IPortalSpotlightBlock,
  IPortalStepsBlock,
  IPortalTopic,
  PortalTone,
} from '../db/portal/portal';
import { PORTAL_HOME_COUNTS, PORTAL_SCROLL_AFTER } from './portalLimits';

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

// Same order as the avatar palette of the static portal.
const AVATAR_TONES: PortalTone[] = [
  'oxblood',
  'slate',
  'forest',
  'indigo',
  'rust',
];

export function avatarTone(name: string): PortalTone {
  const sum = [...name].reduce((total, char) => total + char.charCodeAt(0), 0);
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

// Blocks with a "Ver todas" index (they carry a `heading`).
export type PortalHeadedBlock = Exclude<
  IPortalListBlock,
  IPortalStepsBlock | IPortalRegionsBlock
>;

export const isHeadedBlock = (
  block: IPortalBlock
): block is PortalHeadedBlock => 'heading' in block;

/** The items the home shows for a list block; the rest is "Ver todas". */
export function homeItems<B extends IPortalListBlock>(block: B): B['items'] {
  // An automatic block is already cut to the author's quantity: all of it shows.
  if ('source' in block && block.source?.mode === 'auto') return block.items;
  return block.items.slice(0, PORTAL_HOME_COUNTS[block.type]);
}

/** Whether the home list of this block scrolls inside its section. */
export function scrollsOnHome(block: IPortalListBlock): boolean {
  return homeItems(block).length > PORTAL_SCROLL_AFTER;
}

/** Every item of a list block (the "Ver todas" index). */
export function allItems<B extends IPortalListBlock>(block: B): B['items'] {
  return block.items;
}

/**
 * The steps block the Banner swallows: the first block of the first row, only
 * when that row is a single one. Any other steps block is an ordinary block.
 */
export function bannerBlock(content: IPortalContent): IPortalStepsBlock | null {
  const first = content.rows[0];
  const block = first?.kind === 'single' ? first.blocks[0] : null;
  return block && block.type === 'steps' ? block : null;
}

// Detail button of an item that carries the link of its forum topic.
// Forum topic rows are plain links; anything else keeps the dialog.
export function topicRowLink(
  href: string | undefined,
  forumOrigin: string
): { href: string; target?: string; rel?: string } | undefined {
  if (!href) return undefined;
  const link = resolvePortalHref(href, forumOrigin);
  return link.kind === 'forum' || link.kind === 'external'
    ? { href: link.href, target: link.target, rel: link.rel }
    : undefined;
}

export const forumTopicAction = (href?: string): IPortalAction | undefined =>
  href ? { label: 'Ler no fórum', href } : undefined;

export function buildIndex(block: PortalHeadedBlock): IPortalIndex {
  const title = block.heading.indexTitle;
  switch (block.type) {
    case 'quests':
      return {
        title,
        items: allItems(block).map((q) => ({
          name: q.title,
          subtitle: q.status,
          copy: q.copy,
          action: forumTopicAction(q.href),
        })),
      };
    case 'news':
      return {
        title,
        items: allItems(block).map((n) => ({
          name: n.title,
          subtitle: n.date,
          copy: n.copy,
          action: forumTopicAction(n.href),
        })),
      };
    case 'characters':
      return {
        title,
        items: allItems(block).map((c) => ({
          name: c.title,
          subtitle: c.role,
          copy: c.copy,
        })),
      };
    case 'events':
      return {
        title,
        items: allItems(block).map((e) => ({
          name: e.title,
          subtitle: `${e.day} ${e.month}`,
          copy: e.copy,
        })),
      };
    case 'topics':
      return {
        title,
        items: allItems(block).map((t) => ({
          name: t.title,
          subtitle: t.category,
          copy: t.copy,
        })),
      };
  }
}

// The author line is only added to the detail, never to the index rows.
export function topicDetail(topic: IPortalTopic): IPortalDetail {
  return {
    label: topic.category,
    title: topic.title,
    copy: `${topic.copy}\n\nPublicado por ${topic.author}.`,
  };
}

export type PortalHref =
  | { kind: 'anchor'; href: string }
  | { kind: 'forum'; href: string; target: '_top'; rel: 'noopener' }
  | {
      kind: 'external';
      href: string;
      target: '_blank';
      rel: 'noopener noreferrer';
    }
  | { kind: 'pending' };

// '#x' stays inside the page; '/path' goes to the forum (the portal runs in an
// iframe, hence target _top); https URLs open a new tab; null (or anything
// unrecognised) is "not registered yet".
export function resolvePortalHref(
  href: string | null,
  forumOrigin: string
): PortalHref {
  if (!href) return { kind: 'pending' };
  if (href.startsWith('#')) return { kind: 'anchor', href };
  if (href.startsWith('/') && !href.startsWith('//')) {
    return {
      kind: 'forum',
      href: forumOrigin + href,
      target: '_top',
      rel: 'noopener',
    };
  }
  if (/^https:\/\//i.test(href)) {
    return {
      kind: 'external',
      href,
      target: '_blank',
      rel: 'noopener noreferrer',
    };
  }
  return { kind: 'pending' };
}

/** Paragraphs of a spotlight plot text (split on blank lines). */
export function plotParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Which parts of a spotlight block render (hidden parts and parts with nothing to show are out). */
export function spotlightParts(block: IPortalSpotlightBlock) {
  return {
    plot: block.plot.show,
    recent: block.recent.show,
    ads: block.ads.show && block.items.length > 0,
  };
}

/** Slide index after moving `delta` steps, wrapping around (0 when there is nothing to show). */
export function wrapSlide(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}
