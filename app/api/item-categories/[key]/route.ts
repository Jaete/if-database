import { updateCategoryFromInput } from '@/services/itemCatalog.service';
import {
  asStaff,
  decodeSegment,
  notFound,
  ok,
  readBody,
  type KeyContext,
} from '@/app/api/_item/handlers';

/**
 * Edita a categoria. Coluna extra com dados que sai ou muda de nome responde
 * 409 `column-data` com o impacto; reenviar com `confirmColumns: true` aplica.
 */
export async function PUT(request: Request, { params }: KeyContext<'key'>) {
  return asStaff(async () => {
    const key = decodeSegment((await params).key);
    const { confirmColumns, ...body } = await readBody(request);
    const updated = await updateCategoryFromInput(key, body, {
      confirmColumns: confirmColumns === true,
    });
    return updated ? ok({ key }) : notFound('Categoria não encontrada');
  });
}
