import { releaseItemCategoryField } from '@/services/itemCategory.service';
import {
  asStaff,
  decodeSegment,
  notFound,
  ok,
  readBody,
  type KeyContext,
} from '@/app/api/_item/handlers';
import { ItemInputError } from '@/lib/itemCatalog';

export async function POST(request: Request, { params }: KeyContext<'key'>) {
  return asStaff(async () => {
    const key = decodeSegment((await params).key);
    const { field } = await readBody(request);
    if (typeof field !== 'string' || !field.trim()) {
      throw new ItemInputError('Informe o campo.');
    }
    const result = await releaseItemCategoryField(key, field.trim());
    return result
      ? ok({ success: true })
      : notFound('Categoria não encontrada');
  });
}
