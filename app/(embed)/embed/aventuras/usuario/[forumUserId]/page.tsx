import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { listAdventuresForUser } from '@/services/adventure.service';
import AdventureProfileList from '@/components/AdventureProfileList';

export const metadata: Metadata = { title: 'Aventuras' };

export const dynamic = 'force-dynamic';

export default async function EmbedUserAdventuresPage({
  params,
}: {
  params: Promise<{ forumUserId: string }>;
}) {
  const { forumUserId: raw } = await params;
  if (!/^[1-9]\d{0,9}$/.test(raw)) notFound();

  await connectDB();
  const adventures = await listAdventuresForUser(Number(raw));

  // Read-only and public, like the profile it sits in: no handshake.
  return (
    <main>
      <AdventureProfileList
        adventures={JSON.parse(JSON.stringify(adventures))}
        forumOrigin={process.env.FORUM_ORIGIN ?? ''}
      />
    </main>
  );
}
