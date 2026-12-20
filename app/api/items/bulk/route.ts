import { moveItems, removeItems } from '@/services/itemCatalog.service';
import { asStaff, ok, readBody } from '@/app/api/_item/handlers';
import { ItemInputError } from '@/lib/itemCatalog';

/**
 * Ações em massa sobre itens (só staff).
 * `{ action: 'delete', slugs }` ou `{ action: 'move', slugs, categoryId }`.
 */
export async function POST(request: Request) {
  return asStaff(async () => {
    const body = await readBody(request);
    if (body.action === 'delete') return ok(await removeItems(body.slugs));
    if (body.action === 'move') {
      return ok(await moveItems(body.slugs, body.categoryId));
    }
    throw new ItemInputError('Ação inválida.');
  });
}
