import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { deityArt } from '@/lib/pantheon/art';
import {
  getDeificOrderByDeity,
  withListedSpellLinks,
} from '@/services/deificOrder.service';
import { getDeityBySlug, getDeitySlugs } from '@/services/deity.service';
import DeityScreen from '@/components/DeityScreen';

export const dynamic = 'force-dynamic';

export default async function DeityPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await connectDB();
  const deity = await getDeityBySlug(slug);
  if (!deity) notFound();

  const [order, registered] = await Promise.all([
    getDeificOrderByDeity(slug),
    getDeitySlugs(),
  ]);

  return (
    <main>
      <DeityScreen
        deity={JSON.parse(
          JSON.stringify({ ...deity, image: deityArt(slug, deity) })
        )}
        order={
          order
            ? JSON.parse(JSON.stringify(await withListedSpellLinks(order)))
            : undefined
        }
        registered={registered}
      />
    </main>
  );
}
