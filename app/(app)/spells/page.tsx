import { connectDB } from '@/lib/db';
import { listSpells } from '@/services/compendium.service';
import { getAuthorizedSession } from '@/services/auth.service';
import { canEditCatalog } from '@/lib/roles';
import type ISpell from '@/db/spells/spell.d';
import SpellGrid from '@/components/SpellGrid';

export const dynamic = 'force-dynamic';

export default async function SpellsPage({
  searchParams,
}: {
  searchParams: Promise<{ magia?: string | string[] }>;
}) {
  const { magia } = await searchParams;
  let serialized: ISpell[] = [];
  try {
    await connectDB();
    const session = await getAuthorizedSession();
    serialized = JSON.parse(
      JSON.stringify(
        await listSpells(!!session && canEditCatalog(session.role))
      )
    );
  } catch (error) {
    console.error('Failed to load spells:', error);
  }

  return (
    <main>
      <SpellGrid
        initialSpells={serialized}
        initialSlug={typeof magia === 'string' ? magia : undefined}
      />
    </main>
  );
}
