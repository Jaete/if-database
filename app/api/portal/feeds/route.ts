import { NextResponse, type NextRequest } from 'next/server';
import { guard } from '../_shared';
import { parseFeedsQuery } from '@/lib/portalFeeds';
import { refreshFeed, getFeedSnapshots } from '@/services/forumFeed.service';
import {
  getForumOnline,
  refreshForumOnline,
} from '@/services/forumOnline.service';

export const dynamic = 'force-dynamic';

/**
 * GET ?feed=recentes|noticias|online[&refresh=1] — what the forum feed gives now
 * (sanitised, unfiltered), for the editors' panel. Read-only; the feed URL is
 * fixed on the server.
 */
export async function GET(request: NextRequest) {
  const session = await guard();
  if (session instanceof NextResponse) return session;

  const query = parseFeedsQuery(request.nextUrl.searchParams);
  if (!query.ok) {
    return NextResponse.json({ error: query.error }, { status: 400 });
  }
  const { feed, refresh } = query;
  if (feed === 'online') {
    const online = refresh
      ? await refreshForumOnline(5000)
      : await getForumOnline(5000);
    return NextResponse.json({
      feed,
      ok: online !== null,
      fetchedAt: online?.fetchedAt ?? null,
      snapshot: online,
    });
  }
  const snapshot = refresh
    ? await refreshFeed(feed, 5000)
    : (await getFeedSnapshots([feed], { waitMs: 5000 }))[feed];
  return NextResponse.json({
    feed,
    ok: snapshot !== null && snapshot !== undefined,
    fetchedAt: snapshot?.fetchedAt ?? null,
    entries: snapshot?.entries ?? [],
  });
}
