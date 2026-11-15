import {
  removeEffect,
  updateEffectFromInput,
} from '@/services/itemCatalog.service';
import {
  asStaff,
  decodeSegment,
  notFound,
  ok,
  readBody,
  type KeyContext,
} from '@/app/api/_item/handlers';

type Context = KeyContext<'key'>;

export async function PUT(request: Request, { params }: Context) {
  return asStaff(async () => {
    const key = decodeSegment((await params).key);
    const updated = await updateEffectFromInput(key, await readBody(request));
    return updated ? ok({ key }) : notFound('Efeito não encontrado');
  });
}

/** Em uso por algum item: 409 com a contagem (ver `removeEffect`). */
export async function DELETE(_request: Request, { params }: Context) {
  return asStaff(async () => {
    const key = decodeSegment((await params).key);
    const result = await removeEffect(key);
    return result
      ? ok({ success: true, result })
      : notFound('Efeito não encontrado');
  });
}
