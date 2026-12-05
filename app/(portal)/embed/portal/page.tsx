import { unstable_cache } from 'next/cache';
import Portal from '@/components/Portal';
import { PORTAL_CONTENT } from '@/lib/portalContent';
import {
  applyPortalFeeds,
  collectFeedKeys,
  hasOnlineBlock,
} from '@/lib/portalFeedApply';
import { getFeedSnapshots } from '@/services/forumFeed.service';
import { getForumOnline } from '@/services/forumOnline.service';
import { loadPublishedPortal } from '@/services/portal.service';

export const dynamic = 'force-dynamic';

// A database error must THROW inside the cache (nothing is stored for a
// failure); the fallback to the built-in content happens outside, so it is
// never cached. `publish` expires the 'portal' tag.
const getCachedPortal = unstable_cache(
  () => loadPublishedPortal('main'),
  ['portal-published-v2'],
  { tags: ['portal'], revalidate: 3600 }
);

export default async function PortalPage() {
  let content = PORTAL_CONTENT;
  try {
    content = await getCachedPortal();
  } catch (error) {
    console.error('Falha ao ler o portal publicado', error);
  }
  // Forum feeds go AFTER the 1 h cache above, so they refresh on their own
  // schedule; any failure leaves the manual items (the reserve) in place.
  try {
    const keys = collectFeedKeys(content);
    // The online page is only read when the home has an online block.
    const wantsOnline = hasOnlineBlock(content);
    if (keys.length > 0 || wantsOnline) {
      const [feeds, online] = await Promise.all([
        keys.length > 0
          ? getFeedSnapshots(keys, { waitMs: 1500 })
          : Promise.resolve({}),
        wantsOnline ? getForumOnline(1500) : Promise.resolve(null),
      ]);
      content = applyPortalFeeds(content, feeds, online);
    }
  } catch (error) {
    console.error('Falha ao aplicar os feeds do fórum', error);
  }
  return (
    <Portal content={content} forumOrigin={process.env.FORUM_ORIGIN ?? ''} />
  );
}
