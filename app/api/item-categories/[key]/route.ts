import {
  deleteCategoryByKey,
  updateCategoryFromInput,
} from '@/services/itemCatalog.service';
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
 * Com `columnDefs`, o impacto vem em `details.columnImpact` (409
 * `column-defs-data`) e o reenvio leva `confirm: true`. `expectedUpdatedAt`
 * opcional recusa a edição de uma categoria que mudou depois de aberta.
 */
export async function PUT(request: Request, { params }: KeyContext<'key'>) {
  return asStaff(async () => {
    const key = decodeSegment((await params).key);
    const { confirmColumns, confirm, expectedUpdatedAt, ...body } =
      await readBody(request);
    const updated = await updateCategoryFromInput(key, body, {
      confirmColumns: confirmColumns === true,
      confirm: confirm === true,
      expectedUpdatedAt,
    });
    return updated ? ok({ key }) : notFound('Categoria não encontrada');
  });
}

/**
 * Exclui a categoria. Só a criada no app e sem itens: a do fórum responde 409
 * `category-from-forum`; com itens, 409 `category-has-items` e `details.items`.
 */
export async function DELETE(_request: Request, { params }: KeyContext<'key'>) {
  return asStaff(async () => {
    const key = decodeSegment((await params).key);
    return (await deleteCategoryByKey(key))
      ? ok({ success: true })
      : notFound('Categoria não encontrada');
  });
}
