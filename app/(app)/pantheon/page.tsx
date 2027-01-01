import { connectDB } from '@/lib/db';
import { getPantheonGroups } from '@/services/pantheon.service';
import PantheonIndex from '@/components/PantheonIndex';

export const dynamic = 'force-dynamic';

export default async function PantheonPage() {
  await connectDB();
  const groups = await getPantheonGroups();

  return (
    <main>
      <PantheonIndex groups={groups} />
    </main>
  );
}
