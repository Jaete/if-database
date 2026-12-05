import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PortalPreview from '@/components/PortalPreview';
import { canEditPortal } from '@/lib/portalAccess';
import { PORTAL_FEED_KEYS } from '@/lib/portalFeeds';
import { getFeedSnapshots } from '@/services/forumFeed.service';
import { getForumOnline } from '@/services/forumOnline.service';
import { getAuthorizedSession } from '@/services/auth.service';
import { getDraftPortal } from '@/services/portal.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pré-visualização do portal',
  robots: { index: false, follow: false },
};

// Draft preview for the portal editors; everyone else gets a 404. It starts
// with the saved draft; inside the panel's iframe the client component swaps in
// the form as the editor types (postMessage, same origin only).
export default async function PortalPreviewPage() {
  const session = await getAuthorizedSession();
  if (!session || !(await canEditPortal(session))) notFound();
  const content = await getDraftPortal('main');
  // Every feed, so switching a block to automatic shows up live.
  const feeds = await getFeedSnapshots(PORTAL_FEED_KEYS, {
    waitMs: 3000,
  }).catch(() => ({}));
  // Read even if the saved draft has no online block yet: the panel may add one
  // while the preview is open.
  const online = await getForumOnline(3000).catch(() => null);
  return (
    <PortalPreview
      initialContent={content}
      feeds={feeds}
      online={online}
      forumOrigin={process.env.FORUM_ORIGIN ?? ''}
      previewLabel="Pré-visualização do rascunho"
    />
  );
}
