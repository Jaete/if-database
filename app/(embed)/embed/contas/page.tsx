import type { Metadata } from 'next';
import AccountSwitcher from '@/components/AccountSwitcher';

export const metadata: Metadata = {
  title: 'Trocar de conta',
};

export default function EmbedAccountsPage() {
  return (
    <main>
      <AccountSwitcher forumOrigin={process.env.FORUM_ORIGIN ?? ''} />
    </main>
  );
}
