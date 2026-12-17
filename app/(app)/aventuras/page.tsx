import type { Metadata } from 'next';
import { connectDB } from '@/lib/db';
import { canManageAdventures } from '@/lib/roles';
import {
  ADVENTURES_PAGE_SIZE,
  DEFAULT_ADVENTURE_PARAMS,
} from '@/lib/adventureAdminClient';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  listAdventures,
  listNarratorOptions,
  type IAdventureList,
  type INarratorOption,
} from '@/services/adventureAdmin.service';
import AdventureAdmin from '@/components/AdventureAdmin';

// Dinâmica: a lista só existe para quem tem acesso e muda a cada aventura.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Aventuras · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default async function AdventuresPage({
  searchParams,
}: {
  searchParams: Promise<{ excluida?: string }>;
}) {
  // Set by the detail screen after a delete: the list says what happened.
  const deleted = Number((await searchParams).excluida);
  const deletedTopic =
    Number.isSafeInteger(deleted) && deleted > 0 ? deleted : null;

  // Nada é buscado antes de checar o acesso: a página renderiza mesmo sem
  // login (o AuthGate só esconde o conteúdo no navegador), e tudo o que for
  // passado ao componente vai junto no payload.
  const session = await getAuthorizedSession();
  if (!session) {
    return (
      <main>
        <AdventureAdmin
          initialList={null}
          narrators={null}
          access="anonymous"
          canWrite={false}
          deletedTopic={deletedTopic}
        />
      </main>
    );
  }
  if (!canManageAdventures(session.role)) {
    return (
      <main>
        <AdventureAdmin
          initialList={null}
          narrators={null}
          access="denied"
          canWrite={false}
          deletedTopic={deletedTopic}
        />
      </main>
    );
  }

  let initialList: IAdventureList | null = null;
  let narrators: INarratorOption[] | null = null;
  try {
    await connectDB();
    const reader = { role: session.role };
    const [list, options] = await Promise.all([
      listAdventures(
        {
          limit: String(ADVENTURES_PAGE_SIZE),
          sort: DEFAULT_ADVENTURE_PARAMS.sort,
        },
        reader
      ),
      listNarratorOptions(reader),
    ]);
    initialList = JSON.parse(JSON.stringify(list));
    narrators = JSON.parse(JSON.stringify(options));
  } catch (error) {
    console.error('Failed to load adventures:', error);
  }

  return (
    <main>
      <AdventureAdmin
        initialList={initialList}
        narrators={narrators}
        access="ok"
        canWrite={typeof session.forumUserId === 'number'}
        deletedTopic={deletedTopic}
      />
    </main>
  );
}
