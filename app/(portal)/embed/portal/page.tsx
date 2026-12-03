import { unstable_cache } from 'next/cache';
import Portal from '@/components/Portal';
import { PORTAL_CONTENT } from '@/lib/portalContent';
import { loadPublishedPortal } from '@/services/portal.service';

export const dynamic = 'force-dynamic';

// A database error must THROW inside the cache (nothing is stored for a
// failure); the fallback to the built-in content happens outside, so it is
// never cached. `publish` expires the 'portal' tag.
const getCachedPortal = unstable_cache(
  () => loadPublishedPortal('main'),
  ['portal-published-v1'],
  { tags: ['portal'], revalidate: 3600 }
);

export default async function PortalPage() {
  let content = PORTAL_CONTENT;
  try {
    content = await getCachedPortal();
  } catch (error) {
    console.error('Falha ao ler o portal publicado', error);
  }
  return (
    <Portal content={content} forumOrigin={process.env.FORUM_ORIGIN ?? ''} />
  );
}
