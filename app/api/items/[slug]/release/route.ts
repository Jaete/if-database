import { releaseItemField } from '@/services/item.service';
import {
  asStaff,
  decodeSegment,
  notFound,
  ok,
  readBody,
  type KeyContext,
} from '@/app/api/_item/handlers';
import { ItemInputError } from '@/lib/itemCatalog';

const CATEGORY_FIELDS = ['categoryId', 'categoryKey', 'categoryName'];

/** "Devolver ao fórum": o campo volta a ser atualizado pela importação. */
export async function POST(request: Request, { params }: KeyContext<'slug'>) {
  return asStaff(async () => {
    const slug = decodeSegment((await params).slug);
    const { field } = await readBody(request);
    if (typeof field !== 'string' || !field.trim()) {
      throw new ItemInputError('Informe o campo.');
    }
    // Categoria é um conjunto: os três campos foram protegidos juntos.
    const fields = CATEGORY_FIELDS.includes(field.trim())
      ? CATEGORY_FIELDS
      : [field.trim()];
    let result = null;
    for (const f of fields) result = await releaseItemField(slug, f);
    return result ? ok({ success: true }) : notFound('Item não encontrado');
  });
}
