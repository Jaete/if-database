import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { getAuthorizedSession } from '@/services/auth.service';
import { getClassBySlug, getClassHolder } from '@/services/class.service';
import { getOwnClassSheets } from '@/services/classSheets.service';
import { getClassView } from '@/services/classView.service';
import { canEditCatalog } from '@/lib/roles';
import ClassData from '@/components/ClassData';
import ClassKitEditor from '@/components/ClassKitEditor';
import ClassScreen from '@/components/ClassScreen';

export const dynamic = 'force-dynamic';

export default async function ClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ rascunho?: string }>;
}) {
  const { slug } = await params;
  const { rascunho } = await searchParams;
  await connectDB();
  const view = await getClassView(slug, { preview: rascunho === '1' });
  if (!view) notFound();

  const session = await getAuthorizedSession();
  const sheets = session?.forumUserId
    ? await getOwnClassSheets(slug, session.forumUserId)
    : [];

  // Published edition 1 classes keep the stored document, which staff edits.
  if (view.source === 'class' && view.edition === 1) {
    const result = await getClassBySlug(slug);
    if (!result.success || !result.data) notFound();
    const serialized = JSON.parse(JSON.stringify(result.data));
    if (!canEditCatalog(session?.role)) delete serialized.candidate;
    const holder = await getClassHolder(serialized);
    return (
      <main>
        <ClassData
          characterClass={serialized}
          takenBy={holder}
          sheets={sheets}
        />
      </main>
    );
  }

  // 2.0 classes are edited field by field; the draft preview is read only.
  const editable =
    view.source === 'class' &&
    rascunho !== '1' &&
    canEditCatalog(session?.role);

  return (
    <main>
      {editable ? (
        <ClassKitEditor initialView={view} sheets={sheets} />
      ) : (
        <ClassScreen view={view} sheets={sheets} />
      )}
    </main>
  );
}
