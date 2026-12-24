import type { Metadata } from 'next';
import { canEditPortal } from '@/lib/portalAccess';
import { getAuthorizedSession } from '@/services/auth.service';
import { getPortalForEditor } from '@/services/portal.service';
import {
  HOME_KEY,
  HOME_KIND,
  type IHomeState,
} from '@/services/homeContent.service';
import HomeEditor from '@/components/HomeEditor';

// Dinâmica: o rascunho só existe para quem edita e muda a cada salvamento.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tela inicial · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default async function HomeCmsPage() {
  // Nada é buscado antes de checar o acesso: o que for passado ao componente
  // vai no payload mesmo que o AuthGate esconda a tela.
  const session = await getAuthorizedSession();
  if (!session) {
    return (
      <main>
        <HomeEditor initialState={null} access="anonymous" />
      </main>
    );
  }
  if (!(await canEditPortal(session))) {
    return (
      <main>
        <HomeEditor initialState={null} access="denied" />
      </main>
    );
  }

  // Se a carga falhar, o painel busca de novo no navegador (e mostra o erro).
  let state: IHomeState | null = null;
  try {
    state = JSON.parse(
      JSON.stringify(await getPortalForEditor(HOME_KEY, HOME_KIND))
    );
  } catch (error) {
    console.error('Failed to load the home editor:', error);
  }

  return (
    <main>
      <HomeEditor initialState={state} access="ok" />
    </main>
  );
}
