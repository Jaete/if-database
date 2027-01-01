import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { getDeityPage } from '@/services/pantheon.service';
import DeityScreen from '@/components/DeityScreen';

export const dynamic = 'force-dynamic';

export default async function DeityPage({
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
      <DeityScreen {...data} />
    </main>
  );
}
