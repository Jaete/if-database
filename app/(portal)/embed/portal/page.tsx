import Portal from '@/components/Portal';
import { PORTAL_CONTENT } from '@/lib/portalContent';

export default function PortalPage() {
  return (
    <Portal
      content={PORTAL_CONTENT}
      forumOrigin={process.env.FORUM_ORIGIN ?? ''}
    />
  );
}
