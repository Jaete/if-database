import type { Metadata } from 'next';
import { canEditPortal, isPortalOwner } from '@/lib/portalAccess';
import { getAuthorizedSession } from '@/services/auth.service';
import { getPortalForEditor, PORTAL_KEY } from '@/services/portal.service';
import type { IPortalState } from '@/services/portal.service';
import PortalEditor from '@/components/PortalEditor';

// Dinâmica: o conteúdo só existe para quem edita e muda a cada salvamento.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Portal · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default async function PortalPage() {
  // Nada é buscado antes de checar o acesso: a página renderiza mesmo sem
  // login (o AuthGate só esconde o conteúdo no navegador), e tudo o que for
  // passado ao componente vai junto no payload.
  const session = await getAuthorizedSession();
  if (!session) {
    return (
      <main>
        <PortalEditor
          initialState={null}
          initialIsOwner={false}
          access="anonymous"
        />
      </main>
    );
  }
  if (!(await canEditPortal(session))) {
    return (
      <main>
        <PortalEditor
          initialState={null}
          initialIsOwner={false}
          access="denied"
        />
      </main>
    );
  }

  // Se a carga falhar, o painel busca de novo no navegador (e mostra o erro).
  let state: IPortalState | null = null;
  try {
    state = JSON.parse(JSON.stringify(await getPortalForEditor(PORTAL_KEY)));
  } catch (error) {
    console.error('Failed to load the portal editor:', error);
  }

  return (
    <main>
      <PortalEditor
        initialState={state}
        initialIsOwner={isPortalOwner(session)}
        access="ok"
      />
    </main>
  );
}
