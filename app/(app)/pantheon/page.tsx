import { after } from 'next/server';
import { connectDB } from '@/lib/db';
import { getPantheonGroups } from '@/services/pantheon.service';
import { warmPantheon } from '@/services/pantheonWarm.service';
import PantheonIndex from '@/components/PantheonIndex';

export const dynamic = 'force-dynamic';

export default async function PantheonPage() {
  await connectDB();
  after(warmPantheon);
  const groups = await getPantheonGroups();

  return (
    <main>
      <PantheonIndex groups={groups} />
    </main>
  );
}
