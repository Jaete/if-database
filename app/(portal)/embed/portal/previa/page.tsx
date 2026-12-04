import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PortalPreview from '@/components/PortalPreview';
import { canEditPortal } from '@/lib/portalAccess';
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
  return (
    <PortalPreview
      initialContent={content}
      forumOrigin={process.env.FORUM_ORIGIN ?? ''}
      previewLabel="Pré-visualização do rascunho"
    />
  );
}
