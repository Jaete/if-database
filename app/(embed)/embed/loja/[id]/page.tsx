import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { getCatalog } from '@/services/itemCatalog.service';
import ShopEmbed from '@/components/ShopEmbed';

type Params = Promise<{ id: string }>;

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Loja' };

export default async function EmbedShopPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ ampliada?: string }>;
}) {
  const { id } = await params;
  const { ampliada } = await searchParams;
  if (!/^[0-9a-f]{24}$/i.test(id)) notFound();
  await connectDB();
  // Leitura pública: sem curadoria, avisos nem categorias-rascunho.
  const catalog = JSON.parse(JSON.stringify(await getCatalog(false)));
  if (!catalog.categories.some((c: { _id: string }) => c._id === id)) {
    notFound();
  }
  return (
    <main>
      <ShopEmbed
        catalog={catalog}
        categoryId={id}
        local={ampliada === '1'}
        forumOrigin={process.env.FORUM_ORIGIN ?? ''}
      />
    </main>
  );
}
