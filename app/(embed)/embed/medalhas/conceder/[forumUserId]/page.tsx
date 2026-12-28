import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import MedalPicker from '@/components/MedalPicker';

export const metadata: Metadata = { title: 'Conceder medalha' };

export default async function EmbedGrantMedalPage({
  params,
}: {
  params: Promise<{ forumUserId: string }>;
}) {
  const { forumUserId: raw } = await params;
  const forumUserId = Number(raw);
  if (!/^\d{1,12}$/.test(raw) || forumUserId <= 0) notFound();

  // Nothing is read here: the session comes from the handshake in the browser.
  return (
    <main>
      <MedalPicker
        forumUserId={forumUserId}
        forumOrigin={process.env.FORUM_ORIGIN ?? ''}
      />
    </main>
  );
}
