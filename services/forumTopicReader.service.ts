import { parseTopicPage, type ITopicPost } from '../lib/forumTopicPosts';
import { MAX_BYTES, readLimited } from '../lib/serverSnapshotStore';

/**
 * Reads the END of a forum topic as an anonymous visitor: who posted last.
 * Only reads; counting rounds lives in lib/adventurePostRound.ts. No timers,
 * no polling: a function the caller invokes when something happened.
 *
 * The forum paginates by post offset: `/t376p50-slug` returns the 51st post
 * on (25 per page), any offset works, past the end it answers 200 with no
 * posts. A missing/wrong slug answers 301 to the right one, but the bare
 * `/t{id}` answers 404 in production: without a known slug the reader asks
 * for `/t{id}-` (empty placeholder slug) and follows that redirect. Ad rows (id 0)
 * are dropped by the parser and do not count as posts.
 */

const FALLBACK_ORIGIN = 'https://isekaifantasy.forumbrasil.net';
const USER_AGENT = 'if-database topic reader';
const TIMEOUT_MS = 10_000;
const DEFAULT_PAGE_SIZE = 25;
const MAX_REQUESTS = 6;
const MAX_ADVANCES = 3;
const MAX_BACKSTEPS = 3;
const HINT_BACKOFF = 15;
const FIRST_READ_BACKOFF = 10;
const SLUG_RE = /^[a-z0-9-]{1,120}$/;

export interface ITopicTailHint {
  postCount?: number;
  pageSize?: number;
  slug?: string;
}

export interface ITopicReaderDeps {
  fetchImpl?: typeof fetch;
  /** Defaults to FORUM_ORIGIN; must be https. */
  origin?: string;
}

export type TopicTailResult =
  | {
      ok: true;
      posts: ITopicPost[];
      /**
       * Estimated real posts in the topic: offset of the last page read plus
       * the real posts on it. Exact unless posts were added or removed
       * between the requests of one read.
       */
      postCount: number;
      pageSize: number;
      slug?: string;
      foundNarrator: boolean;
    }
  | { ok: false; problem: 'login' | 'gone' | 'transient' };

export const normalizeName = (name: string): string =>
  name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

const isSafeCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

class Stop extends Error {
  constructor(
    readonly problem: 'login' | 'gone' | 'transient',
    readonly budget = false
  ) {
    super(problem);
  }
}

interface IPage {
  posts: ITopicPost[];
  page: { current: number; total: number } | null;
}

export async function readTopicTail(args: {
  topicId: number;
  narratorName: string;
  hint?: ITopicTailHint;
  deps?: ITopicReaderDeps;
}): Promise<TopicTailResult> {
  const { topicId, narratorName, hint, deps } = args;
  try {
    if (!Number.isSafeInteger(topicId) || topicId <= 0) {
      return { ok: false, problem: 'gone' };
    }
    const origin = new URL(
      deps?.origin || process.env.FORUM_ORIGIN || FALLBACK_ORIGIN
    );
    if (origin.protocol !== 'https:')
      return { ok: false, problem: 'transient' };
    const fetchImpl = deps?.fetchImpl ?? fetch;
    const topicPath = `/t${topicId}`;
    const narrator = normalizeName(narratorName);

    let slug = hint?.slug && SLUG_RE.test(hint.slug) ? hint.slug : undefined;
    let requests = 0;

    const slugOf = (pathname: string): string | undefined => {
      const m = new RegExp(
        `^/t${topicId}(?:p[0-9]+)?-([a-z0-9-]{1,120})$`
      ).exec(pathname);
      return m ? m[1] : undefined;
    };
    const pathFor = (start: number) =>
      `${topicPath}${start > 0 ? `p${start}` : ''}-${slug ?? ''}`;

    // One HTTP call; follows at most one same-topic redirect.
    async function request(path: string): Promise<string> {
      let target = origin.origin + path;
      for (let hop = 0; hop < 2; hop += 1) {
        // The cap counts HTTP calls, redirects included.
        if (requests >= MAX_REQUESTS) throw new Stop('transient', true);
        requests += 1;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
        try {
          const res = await fetchImpl(target, {
            redirect: 'manual',
            credentials: 'omit',
            cache: 'no-store',
            signal: controller.signal,
            headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
          });
          if (res.status >= 300 && res.status < 400) {
            // Release the connection; the body is not needed.
            void res.body?.cancel().catch(() => {});
            const location = res.headers.get('location');
            let next: URL;
            try {
              next = new URL(location ?? '', target);
            } catch {
              throw new Stop('transient');
            }
            if (/login/i.test(next.pathname + next.search)) {
              throw new Stop('login');
            }
            const samePlace =
              next.origin === origin.origin &&
              !next.search &&
              (next.pathname === topicPath ||
                new RegExp(`^/t${topicId}(?:p[0-9]+)?(?:-[a-z0-9-]*)?$`).test(
                  next.pathname
                ));
            if (hop === 1 || !samePlace) throw new Stop('transient');
            const found = slugOf(next.pathname);
            if (found) slug = found;
            target = next.origin + next.pathname;
            continue;
          }
          if (res.status === 404 || res.status === 410) throw new Stop('gone');
          if (res.status === 401 || res.status === 403) throw new Stop('login');
          if (!res.ok) throw new Stop('transient');
          return await readLimited(res, MAX_BYTES);
        } catch (e) {
          if (e instanceof Stop) throw e;
          throw new Stop('transient');
        } finally {
          clearTimeout(timer);
        }
      }
      throw new Stop('transient');
    }

    async function fetchPage(start: number): Promise<IPage> {
      const html = await request(pathFor(start));
      const parsed = parseTopicPage(html);
      return { posts: parsed.posts, page: parsed.page };
    }

    // Extra pages after the first window: running out of requests keeps what
    // was already read instead of failing the whole read.
    async function extraPage(start: number): Promise<IPage | null> {
      try {
        return await fetchPage(start);
      } catch (e) {
        if (e instanceof Stop && e.budget) return null;
        throw e;
      }
    }

    const budgetLeft = () => requests < MAX_REQUESTS;
    let pageSize =
      isSafeCount(hint?.pageSize) && hint.pageSize > 0
        ? hint.pageSize
        : DEFAULT_PAGE_SIZE;
    const seen = new Map<number, ITopicPost>();
    const merge = (posts: ITopicPost[]) => {
      for (const p of posts) if (p.id > 0) seen.set(p.id, p);
    };

    let start =
      isSafeCount(hint?.postCount) && hint.postCount > 0
        ? Math.max(0, hint.postCount - HINT_BACKOFF)
        : -1;
    let current: IPage | null = null;

    if (start >= 0) {
      current = await fetchPage(start);
      // Past the end (the topic lost posts) or unreadable: read from page 1.
      if (current.posts.length === 0) start = -1;
    }
    if (start < 0) {
      const first = await fetchPage(0);
      if (first.posts.length === 0 && !first.page) {
        throw new Stop('transient');
      }
      if (first.page && first.page.total > 1 && first.posts.length > 0) {
        pageSize = first.posts.length;
      }
      const total = first.page?.total ?? 1;
      start = Math.max(0, (total - 1) * pageSize - FIRST_READ_BACKOFF);
      current = start === 0 ? first : await fetchPage(start);
      if (current.posts.length === 0) throw new Stop('transient');
    }
    if (!current) throw new Stop('transient');

    merge(current.posts);
    let lowStart = start;
    let lastStart = start;
    let lastCount = current.posts.length;

    // Walk forward while pages come back full and the forum has more.
    for (let step = 0; step < MAX_ADVANCES; step += 1) {
      if (
        !budgetLeft() ||
        lastCount < pageSize ||
        !current.page ||
        current.page.current >= current.page.total
      ) {
        break;
      }
      const nextStart = lastStart + lastCount;
      const next = await extraPage(nextStart);
      if (!next || next.posts.length === 0) break;
      merge(next.posts);
      current = next;
      lastStart = nextStart;
      lastCount = next.posts.length;
    }

    const hasNarrator = () =>
      [...seen.values()].some((p) => normalizeName(p.author) === narrator);

    // No narrator post in the window: step back a page at a time.
    for (let back = 0; back < MAX_BACKSTEPS; back += 1) {
      if (hasNarrator() || lowStart <= 0 || !budgetLeft()) break;
      lowStart = Math.max(0, lowStart - pageSize);
      const earlier = await extraPage(lowStart);
      if (!earlier || earlier.posts.length === 0) break;
      merge(earlier.posts);
    }

    const posts = [...seen.values()].sort((a, b) => a.id - b.id);
    return {
      ok: true,
      posts,
      postCount: lastStart + lastCount,
      pageSize,
      ...(slug ? { slug } : {}),
      foundNarrator: hasNarrator(),
    };
  } catch (e) {
    if (e instanceof Stop) return { ok: false, problem: e.problem };
    return { ok: false, problem: 'transient' };
  }
}
