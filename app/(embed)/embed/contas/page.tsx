import type { Metadata } from 'next';
import AccountSwitcher from '@/components/AccountSwitcher';

export const metadata: Metadata = {
  title: 'Trocar de conta',
};

export default async function EmbedAccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ voltar?: string | string[] }>;
}) {
  const { voltar } = await searchParams;
  return (
    <main>
      <AccountSwitcher
        forumOrigin={process.env.FORUM_ORIGIN ?? ''}
        returnTo={typeof voltar === 'string' ? voltar : undefined}
      />
    </main>
  );
}
