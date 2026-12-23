import type { Metadata } from 'next';
import { FORUM_BASE } from '@/services/forumAuth.service';
import ConfirmLink from '@/components/AccountVault/Confirm';

export const metadata: Metadata = {
  title: 'Vincular conta · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default function ConfirmAccountPage() {
  return (
    <main>
      <ConfirmLink forumOrigin={FORUM_BASE.replace(/\/+$/, '')} />
    </main>
  );
}
