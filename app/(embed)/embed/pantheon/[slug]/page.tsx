import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { getDeityPage } from '@/services/pantheon.service';
import DeityScreen from '@/components/DeityScreen';
import EmbedCloseBridge from '@/components/EmbedCloseBridge';

export const dynamic = 'force-dynamic';

export default async function EmbedDeityPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await connectDB();
  const data = await getDeityPage(slug);
  if (!data) notFound();

  return (
    <main>
      <EmbedCloseBridge forumOrigin={process.env.FORUM_ORIGIN ?? ''} />
      <DeityScreen {...data} basePath="/embed/pantheon" variant="embed" />
    </main>
  );
}
