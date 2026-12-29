import { connectDB } from '@/lib/db';
import { listTalents } from '@/services/compendium.service';
import { getAuthorizedSession } from '@/services/auth.service';
import { canEditCatalog } from '@/lib/roles';
import type ITalentDoc from '@/db/talents/talent.d';
import TalentGrid from '@/components/TalentGrid';

export const dynamic = 'force-dynamic';

export default async function TalentsPage() {
  let serialized: ITalentDoc[] = [];
  try {
    await connectDB();
    const session = await getAuthorizedSession();
    serialized = JSON.parse(
      JSON.stringify(
        await listTalents(!!session && canEditCatalog(session.role))
      )
    );
  } catch (error) {
    console.error('Failed to load talents:', error);
  }

  return (
    <main>
      <TalentGrid initialTalents={serialized} />
    </main>
  );
}
