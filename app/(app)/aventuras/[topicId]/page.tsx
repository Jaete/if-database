import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { canManageAdventures } from '@/lib/roles';
import { getAuthorizedSession } from '@/services/auth.service';
import { AdventureError, parseTopicId } from '@/services/adventure.service';
import {
  getAdventureAdmin,
  listNarratorOptions,
  type IAdventureAdminView,
  type INarratorOption,
} from '@/services/adventureAdmin.service';
import AdventureAdminDetail from '@/components/AdventureAdminDetail';

// Dinâmica: o detalhe só existe para quem tem acesso e muda a cada ação.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Aventura · Bestiário de Terralém',
  robots: { index: false, follow: false },
};

export default async function AdventureDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ topicId: string }>;
  searchParams: Promise<{ criada?: string }>;
}) {
  const topicId = parseTopicId((await params).topicId);
  if (!topicId) notFound();
  const justCreated = (await searchParams).criada === '1';

  // Nada é buscado antes de checar o acesso (mesma regra da lista).
  const session = await getAuthorizedSession();
  const base = {
    topicId,
    justCreated,
    initialView: null,
    narrators: null,
    canWrite: false,
  };
  if (!session) {
    return (
      <main>
        <AdventureAdminDetail {...base} access="anonymous" />
      </main>
    );
  }
  if (!canManageAdventures(session.role)) {
    return (
      <main>
        <AdventureAdminDetail {...base} access="denied" />
      </main>
    );
  }

  let initialView: IAdventureAdminView | null = null;
  let narrators: INarratorOption[] | null = null;
  try {
    await connectDB();
    const reader = { role: session.role };
    const [view, options] = await Promise.all([
      getAdventureAdmin(topicId, reader),
      listNarratorOptions(reader),
    ]);
    initialView = JSON.parse(JSON.stringify(view));
    narrators = JSON.parse(JSON.stringify(options));
  } catch (error) {
    if (error instanceof AdventureError && error.status === 404) notFound();
    console.error('Failed to load adventure:', error);
  }

  return (
    <main>
      <AdventureAdminDetail
        topicId={topicId}
        justCreated={justCreated}
        initialView={initialView}
        narrators={narrators}
        access="ok"
        canWrite={typeof session.forumUserId === 'number'}
      />
    </main>
  );
}
