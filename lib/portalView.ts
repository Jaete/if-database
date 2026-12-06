import type {
  IPortalAction,
  IPortalBlock,
  IPortalContent,
  IPortalDetail,
  IPortalIndex,
  IPortalListBlock,
  IPortalNavItem,
  IPortalOnlineBlock,
  IPortalRegionsBlock,
  IPortalSpotlightBlock,
  IPortalStepsBlock,
  IPortalTopic,
  PortalTone,
} from '../db/portal/portal';
import { FORUM_ONLINE_LIMITS } from './forumOnline';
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

export type PortalNavHref =
  | Exclude<PortalHref, { kind: 'forum' | 'external' }>
  | {
      kind: 'forum' | 'external';
      href: string;
      target: '_top' | '_blank';
      rel: string;
    };

/** Link of a menu item: `newTab`, when set, overrides the default target. */
export function resolveNavHref(
  item: Pick<IPortalNavItem, 'href' | 'newTab'>,
  forumOrigin: string
): PortalNavHref {
  const link = resolvePortalHref(item.href, forumOrigin);
  if (item.newTab === undefined) return link;
  if (link.kind !== 'forum' && link.kind !== 'external') return link;
  return { ...link, target: item.newTab ? '_blank' : '_top' };
}

/** Whether a menu item link opens a new tab when `newTab` is unset. */
export const navOpensNewTabByDefault = (href: string) =>
  /^https:\/\//i.test(href);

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

// ---- "Quem está no fórum" (online block)

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** pt-BR thousands separator, done by hand so server and browser always agree. */
export function formatCount(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** "usuário" / "usuários" for the big sentence "Há N usuários online". */
export function onlineUsersWord(total: number): string {
  return plural(total, 'usuário', 'usuários');
}

/** "9 registrados, 1 invisível e 4 visitantes" (singular/plural per number). */
export function onlineCountsText(
  registered: number,
  hidden: number,
  guests: number
): string {
  const part = (n: number, one: string, many: string) =>
    `${formatCount(n)} ${plural(n, one, many)}`;
  return `${part(registered, 'registrado', 'registrados')}, ${part(hidden, 'invisível', 'invisíveis')} e ${part(guests, 'visitante', 'visitantes')}`;
}

/** "31 membros" for the 24 h toggle. */
export function onlineMembersText(count: number): string {
  return `${formatCount(count)} ${plural(count, 'membro', 'membros')}`;
}

/**
 * "31 membros" for the 24 h toggle; "50 membros ou mais" when the parser hit
 * its cap (the list may be cut, so the count is a floor).
 */
export function onlineDayText(
  count: number,
  cap: number = FORUM_ONLINE_LIMITS.names
): string {
  return `${onlineMembersText(count)}${count >= cap ? ' ou mais' : ''}`;
}

/**
 * "hh:mm" of an ISO instant at GMT-3 (the forum's clock), plus the matching
 * local ISO string for <time>. Pure UTC arithmetic: no Intl and no time zone
 * of the machine, so the server and the browser print the same text.
 */
export function onlineUpdatedAt(
  iso: string
): { text: string; dateTime: string } | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const local = new Date(ms - 3 * 3_600_000).toISOString();
  return { text: local.slice(11, 16), dateTime: `${local.slice(0, 16)}-03:00` };
}

/** What the online block shows, derived from its switches and snapshot. */
export function onlineView(block: IPortalOnlineBlock) {
  const snap = block.snapshot;
  if (!snap) return null;
  const { show } = block;
  const names = show.now ? snap.now.slice(0, block.limit) : [];
  // The feed cuts the names to `limit`; the rest is what the counts still owe.
  const more = show.now ? Math.max(0, snap.registered - names.length) : 0;
  const last24h = show.last24h ? snap.last24h : [];
  const record = show.record ? snap.record : null;
  const totals =
    show.totals && (snap.members !== null || snap.posts !== null)
      ? { members: snap.members, posts: snap.posts }
      : null;
  return {
    total: snap.total,
    totalText: formatCount(snap.total),
    usersWord: onlineUsersWord(snap.total),
    counts: onlineCountsText(snap.registered, snap.hidden, snap.guests),
    showNow: show.now,
    names,
    more,
    // Nobody registered and nobody invisible: only guests (or nobody at all).
    onlyGuests: snap.registered === 0 && snap.hidden === 0,
    // Nobody registered in view, but some invisible members are online.
    onlyHidden: snap.registered === 0 && snap.hidden > 0,
    last24h,
    record,
    totals,
    hasAside: record !== null || totals !== null,
    updated: onlineUpdatedAt(snap.fetchedAt),
  };
}
