import type { Metadata } from 'next';
import { after } from 'next/server';
import { connectDB } from '@/lib/db';
import { getPantheonGroups } from '@/services/pantheon.service';
import { warmPantheon } from '@/services/pantheonWarm.service';
import PantheonIndex from '@/components/PantheonIndex';
import EmbedCloseBridge from '@/components/EmbedCloseBridge';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Divindades',
};

export default async function EmbedPantheonPage() {
  await connectDB();
  after(warmPantheon);
  const groups = await getPantheonGroups();

  return (
    <main>
      <EmbedCloseBridge forumOrigin={process.env.FORUM_ORIGIN ?? ''} />
      <PantheonIndex groups={groups} basePath="/embed/pantheon" />
    </main>
  );
}
