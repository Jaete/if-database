import type { Metadata } from 'next';
import { FORUM_BASE } from '@/services/forumAuth.service';
import AccountVault from '@/components/AccountVault';

export const metadata: Metadata = {
  title: 'Contas do fórum · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default function AccountsPage() {
  return (
    <main>
      <AccountVault forumOrigin={FORUM_BASE.replace(/\/+$/, '')} />
    </main>
  );
}
