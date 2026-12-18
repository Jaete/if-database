import { createCategoryFromInput } from '@/services/itemCatalog.service';
import { asStaff, ok, readBody } from '@/app/api/_item/handlers';

/**
 * Cria uma categoria do app (só a staff): nome, loja, tipo de item, descrição
 * e colunas. Sem `columnDefs`, nascem "Nome" e "Preço". Campos fora dessa lista
 * são ignorados.
 */
export async function POST(request: Request) {
  return asStaff(async () => {
    const created = await createCategoryFromInput(await readBody(request));
    return ok(created);
  });
}
