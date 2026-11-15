import { releaseItemEffectField } from '@/services/itemEffect.service';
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
    const result = await releaseItemEffectField(key, field.trim());
    return result ? ok({ success: true }) : notFound('Efeito não encontrado');
  });
}
