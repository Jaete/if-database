import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLinkedAccountGroups } from '@/services/linkedAccounts.service';
import LinkedAccounts from '@/components/LinkedAccounts';

// Dinâmica: depende de quem pede e muda a cada conta vinculada.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Contas vinculadas · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default async function LinkedAccountsPage() {
  // The service checks the role in the database and reads nothing otherwise.
  const groups = await getLinkedAccountGroups();
  if (!groups) notFound();

  return (
    <main>
      <LinkedAccounts groups={groups} />
    </main>
  );
}
