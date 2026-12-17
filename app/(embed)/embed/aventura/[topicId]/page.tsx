import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { parseTopicId } from '@/lib/adventure';
import { getAdventureView } from '@/services/adventure.service';
import AdventurePanel from '@/components/AdventurePanel';

export const metadata: Metadata = { title: 'Aventura' };

// Always fresh: the group changes while the topic is open.
export const dynamic = 'force-dynamic';

export default async function EmbedAdventurePage({
  params,
}: {
  params: Promise<{ topicId: string }>;
}) {
  const { topicId: rawTopicId } = await params;
  const topicId = parseTopicId(rawTopicId);
  if (!topicId) notFound();

  await connectDB();
  const adventure = await getAdventureView(topicId);

  // Nothing is read from searchParams on purpose: who is reading is found by
  // the postMessage handshake with the forum page (see useEmbedIdentity), and
  // the permission flags come from the API with the session cookie.
  return (
    <main>
      <AdventurePanel
        topicId={topicId}
        forumOrigin={process.env.FORUM_ORIGIN ?? ''}
        initialAdventure={JSON.parse(JSON.stringify(adventure))}
      />
    </main>
  );
}
