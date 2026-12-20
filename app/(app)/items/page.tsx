import { connectDB } from '@/lib/db';
import { getAuthorizedSession } from '@/services/auth.service';
import { getCatalog } from '@/services/itemCatalog.service';
import type { ICatalog } from '@/lib/itemCatalog';
import ItemCatalog from '@/components/ItemCatalog';
import { canEditCatalog } from '@/lib/roles';

// Dinâmica: a leitura da staff leva marcas (curadoria, avisos) que o visitante
// não recebe, e o catálogo muda a cada edição.
export const dynamic = 'force-dynamic';

export const metadata = { title: 'Itens · Bestiário de Terralém' };

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string | string[] }>;
}) {
  const { item } = await searchParams;
  let catalog: ICatalog = { shops: [], items: [], categories: [], effects: [] };
  try {
    await connectDB();
    const session = await getAuthorizedSession();
    const staff = !!session && canEditCatalog(session.role);
    catalog = JSON.parse(JSON.stringify(await getCatalog(staff)));
  } catch (error) {
    console.error('Failed to load items:', error);
  }

  return (
    <main>
      <ItemCatalog
        initial={catalog}
        initialItem={typeof item === 'string' ? item : undefined}
      />
    </main>
  );
}
