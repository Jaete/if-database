import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import {
  getDeificOrderByDeity,
  withListedSpellLinks,
} from '@/services/deificOrder.service';
import { getAllDeities, getDeityBySlug } from '@/services/deity.service';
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

  const [order, deities] = await Promise.all([
    getDeificOrderByDeity(slug),
    getAllDeities(),
  ]);

  return (
    <main>
      <DeityScreen
        deity={JSON.parse(JSON.stringify(deity))}
        order={
          order
            ? JSON.parse(JSON.stringify(await withListedSpellLinks(order)))
            : undefined
        }
        registered={deities.map((other) => other.slug)}
      />
    </main>
  );
}
