import { redactSummon } from '@/db/summons/redact';
import type { ISummonView } from '@/db/summons/summon';
import { connectDB } from '@/lib/db';
import { canEditCatalog } from '@/lib/roles';
import { getAuthorizedSession } from '@/services/auth.service';
import { getAllSummons } from '@/services/summon.service';
import AnimalsPageClient from './AnimalsPageClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Animais e Companheiros · Bestiário de Terralém',
};

export default async function AnimalsPage() {
  // Left undefined on failure, so the client fetches the list itself.
  let animals: ISummonView[] | undefined;
  try {
    await connectDB();
    const [all, session] = await Promise.all([
      getAllSummons('animal'),
      getAuthorizedSession(),
    ]);
    const isStaff = canEditCatalog(session?.role);
    animals = all.flatMap((doc) => redactSummon(doc, isStaff) ?? []);
  } catch (error) {
    console.error('Failed to load animals:', error);
  }

  return <AnimalsPageClient initialAnimals={animals} />;
}
