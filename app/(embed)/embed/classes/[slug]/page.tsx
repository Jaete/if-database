import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { getClassBySlug, getClassHolder } from '@/services/class.service';
import { getOwnClassSheets } from '@/services/classSheets.service';
import { getClassView } from '@/services/classView.service';
import { getEmbedSession } from '@/services/embedAuth.service';
import ClassData from '@/components/ClassData';
import ClassScreen from '@/components/ClassScreen';
import EmbedCloseBridge from '@/components/EmbedCloseBridge';

export const dynamic = 'force-dynamic';

type Params = Promise<{ slug: string }>;

const loadView = cache(async (slug: string) => {
  await connectDB();
  return getClassView(slug);
});

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const view = await loadView(slug);
  return { title: view ? view.header.name : 'Classe não encontrada' };
}

export default async function EmbedClassPage({ params }: { params: Params }) {
  const { slug } = await params;
  const view = await loadView(slug);
  if (!view) notFound();

  const session = await getEmbedSession();
  const sheets = session
    ? await getOwnClassSheets(slug, session.forumUserId)
    : [];

  let body = (
    <ClassScreen
      view={view}
      sheets={sheets}
      basePath="/embed/classes"
      compact
    />
  );
  if (view.source === 'class' && view.edition === 1) {
    const result = await getClassBySlug(slug);
    if (!result.success || !result.data) notFound();
    const serialized = JSON.parse(JSON.stringify(result.data));
    delete serialized.candidate;
    const holder = await getClassHolder(serialized);
    body = (
      <ClassData
        characterClass={serialized}
        takenBy={holder}
        sheets={sheets}
        basePath="/embed/classes"
        compact
        readOnly
      />
    );
  }

  return (
    <main>
      {/* FORUM_ORIGIN é server-only e desce como prop, igual à árvore. */}
      <EmbedCloseBridge forumOrigin={process.env.FORUM_ORIGIN ?? ''} />
      {body}
    </main>
  );
}
