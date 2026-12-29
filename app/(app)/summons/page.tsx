import { redactSummon } from '@/db/summons/redact';
import type { ISummonView } from '@/db/summons/summon';
import { connectDB } from '@/lib/db';
import { canEditCatalog } from '@/lib/roles';
import { getAuthorizedSession } from '@/services/auth.service';
import { getAllSummons } from '@/services/summon.service';
import SummonsPageClient from './SummonsPageClient';

export const dynamic = 'force-dynamic';

export default async function SummonsPage() {
  // Left undefined on failure, so the client fetches the list itself.
  let summons: ISummonView[] | undefined;
  try {
    await connectDB();
    const [all, session] = await Promise.all([
      getAllSummons(),
      getAuthorizedSession(),
    ]);
    const isStaff = canEditCatalog(session?.role);
    summons = all.flatMap((doc) => redactSummon(doc, isStaff) ?? []);
  } catch (error) {
    console.error('Failed to load summons:', error);
  }

  return <SummonsPageClient initialSummons={summons} />;
}
