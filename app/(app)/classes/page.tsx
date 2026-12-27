import { connectDB } from '@/lib/db';
import { getAuthorizedSession } from '@/services/auth.service';
import { getClassOptions } from '@/services/class.service';
import {
  getOwnSheetsBySlug,
  type IOwnClassSheet,
} from '@/services/classSheets.service';
import ClassGrid from '@/components/ClassGrid';
import type { IClassOption } from '@/components/ClassGrid/useClassGrid';

export const dynamic = 'force-dynamic';

export default async function ClassesPage() {
  let serialized: IClassOption[] = [];
  let sheets: Record<string, IOwnClassSheet[]> = {};
  try {
    await connectDB();
    // Projeção magra: a listagem não precisa dos 20 níveis de cada classe.
    serialized = JSON.parse(JSON.stringify(await getClassOptions()));
    const session = await getAuthorizedSession();
    if (session?.forumUserId) {
      sheets = await getOwnSheetsBySlug(session.forumUserId);
    }
  } catch (error) {
    console.error('Failed to load classes:', error);
  }

  return (
    <main>
      <ClassGrid initialClasses={serialized} sheets={sheets} />
    </main>
  );
}
