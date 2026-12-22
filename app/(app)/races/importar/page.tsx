import type { Metadata } from 'next';
import { canEditCatalog } from '@/lib/roles';
import { getAuthorizedSession } from '@/services/auth.service';
import RaceDocImport from '@/components/RaceDocImport';

// Dinâmica: o acesso depende da sessão de quem pede.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Importar raça de documento · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default async function ImportRaceDocPage() {
  // A permissão é conferida antes de renderizar qualquer coisa: a página
  // renderiza mesmo sem login (o AuthGate só esconde o conteúdo no navegador).
  const session = await getAuthorizedSession();
  if (!session) {
    return (
      <main>
        <RaceDocImport access="anonymous" />
      </main>
    );
  }
  if (!canEditCatalog(session.role)) {
    return (
      <main>
        <RaceDocImport access="denied" />
      </main>
    );
  }
  return (
    <main>
      <RaceDocImport />
    </main>
  );
}
