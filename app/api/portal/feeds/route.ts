import { NextResponse, type NextRequest } from 'next/server';
import { guard } from '../_shared';
import { PORTAL_FEEDS, isPortalFeedKey } from '@/lib/portalFeeds';
import { refreshFeed, getFeedSnapshots } from '@/services/forumFeed.service';

export const dynamic = 'force-dynamic';

/**
 * GET ?feed=recentes|noticias[&refresh=1] — what the forum feed gives now
 * (sanitised, unfiltered), for the editors' panel. Read-only; the feed URL is
 * fixed on the server.
 */
export async function GET(request: NextRequest) {
  const session = await guard();
  if (session instanceof NextResponse) return session;

  const params = request.nextUrl.searchParams;
  for (const name of params.keys()) {
    if (name !== 'feed' && name !== 'refresh') {
      return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 });
    }
  }
  const feed = params.get('feed');
  if (!isPortalFeedKey(feed)) {
    return NextResponse.json(
      { error: `Use feed=${Object.keys(PORTAL_FEEDS).join('|')}` },
      { status: 400 }
    );
  }
  const snapshot =
    params.get('refresh') === '1'
      ? await refreshFeed(feed, 5000)
      : (await getFeedSnapshots([feed], { waitMs: 5000 }))[feed];
  return NextResponse.json({
    feed,
    ok: snapshot !== null && snapshot !== undefined,
    fetchedAt: snapshot?.fetchedAt ?? null,
    entries: snapshot?.entries ?? [],
  });
}
