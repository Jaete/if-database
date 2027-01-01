import type { Metadata } from 'next';
import { connectDB } from '@/lib/db';
import { getPantheonGroups } from '@/services/pantheon.service';
import PantheonIndex from '@/components/PantheonIndex';
import EmbedCloseBridge from '@/components/EmbedCloseBridge';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Divindades',
};

export default async function EmbedPantheonPage() {
  await connectDB();
  const groups = await getPantheonGroups();

  return (
    <main>
      <EmbedCloseBridge forumOrigin={process.env.FORUM_ORIGIN ?? ''} />
      <PantheonIndex groups={groups} basePath="/embed/pantheon" />
    </main>
  );
}
