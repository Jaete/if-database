import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { parseTopicId } from '@/lib/adventure';
import { getAdventureView } from '@/services/adventure.service';
import { getXpPools } from '@/services/adventureXp.service';
import AdventureFinish from '@/components/AdventureFinish';
import EmbedCloseBridge from '@/components/EmbedCloseBridge';

export const metadata: Metadata = { title: 'Finalizar aventura' };

// Always fresh: the group and its XP change while the topic is open.
export const dynamic = 'force-dynamic';

export default async function EmbedAdventureFinishPage({
  params,
}: {
  params: Promise<{ topicId: string }>;
}) {
  const { topicId: rawTopicId } = await params;
  const topicId = parseTopicId(rawTopicId);
  if (!topicId) notFound();

  await connectDB();
  const adventure = await getAdventureView(topicId);
  const pools = adventure
    ? await getXpPools(adventure.participants.map((p) => p.player._id))
    : {};

  // Nothing is read from searchParams on purpose: who is looking is found by
  // the postMessage handshake with the forum page (see useEmbedIdentity), and
  // the permission flags come from the API with the session cookie.
  const forumOrigin = process.env.FORUM_ORIGIN ?? '';
  return (
    <main>
      <AdventureFinish
        topicId={topicId}
        forumOrigin={forumOrigin}
        initialAdventure={JSON.parse(JSON.stringify(adventure))}
        pools={pools}
      />
      <EmbedCloseBridge forumOrigin={forumOrigin} />
    </main>
  );
}
