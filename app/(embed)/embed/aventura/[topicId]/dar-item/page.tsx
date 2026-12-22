import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { parseTopicId } from '@/lib/adventure';
import { getAdventureView } from '@/services/adventure.service';
import AdventureGrant from '@/components/AdventureGrant';
import EmbedCloseBridge from '@/components/EmbedCloseBridge';

export const metadata: Metadata = { title: 'Dar item' };

// Always fresh: the group and the ledger change while the topic is open.
export const dynamic = 'force-dynamic';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export default async function EmbedAdventureGrantItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ topicId: string }>;
  searchParams: Promise<{
    post?: string | string[];
    only?: string | string[];
    edit?: string | string[];
  }>;
}) {
  const { topicId: rawTopicId } = await params;
  const topicId = parseTopicId(rawTopicId);
  if (!topicId) notFound();

  // `post` is the forum post the entry is tied to (required); `only` opens the
  // screen with just that sheet marked.
  const query = await searchParams;
  const rawPost = Array.isArray(query.post) ? query.post[0] : query.post;
  const post = parseTopicId(rawPost);
  if (!post) notFound();
  const rawOnly = Array.isArray(query.only) ? query.only[0] : query.only;
  const only = rawOnly && OBJECT_ID.test(rawOnly) ? rawOnly.toLowerCase() : '';

  // `edit` opens the screen editing that entry (the finish screen's "Editar").
  const rawEdit = Array.isArray(query.edit) ? query.edit[0] : query.edit;
  const edit = rawEdit && OBJECT_ID.test(rawEdit) ? rawEdit.toLowerCase() : '';

  await connectDB();
  const adventure = await getAdventureView(topicId);

  // Who is looking is found by the postMessage handshake with the forum page
  // (see useEmbedIdentity); the permission flags come from the API.
  const forumOrigin = process.env.FORUM_ORIGIN ?? '';
  return (
    <main>
      <AdventureGrant
        kind="item"
        topicId={topicId}
        post={post}
        only={only}
        edit={edit}
        forumOrigin={forumOrigin}
        initialAdventure={JSON.parse(JSON.stringify(adventure))}
      />
      <EmbedCloseBridge forumOrigin={forumOrigin} />
    </main>
  );
}
