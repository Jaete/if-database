import type { Metadata } from 'next';
import { connectDB } from '@/lib/db';
import type { IMedalView } from '@/lib/medal';
import { canManageMedals } from '@/lib/roles';
import { getAuthorizedSession } from '@/services/auth.service';
import { listMedals } from '@/services/medal.service';
import MedalsManager from '@/components/MedalsManager';

// Dinâmica: depende de quem pede.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Medalhas · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default async function MedalsCmsPage() {
  // Nada é buscado antes de checar o acesso.
  const session = await getAuthorizedSession();
  if (!session || !canManageMedals(session.role)) {
    return (
      <main>
        <MedalsManager
          initialMedals={[]}
          access={session ? 'denied' : 'anonymous'}
        />
      </main>
    );
  }

  await connectDB();
  const medals: IMedalView[] = JSON.parse(
    JSON.stringify(await listMedals(session))
  );

  return (
    <main>
      <MedalsManager initialMedals={medals} access="ok" />
    </main>
  );
}
