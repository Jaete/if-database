import {
  asStaff,
  decodeSegment,
  notFound,
  ok,
  readBody,
  type KeyContext,
} from '@/app/api/_item/handlers';
import {
  renameCustomShop,
  deleteCustomShop,
} from '@/services/itemShop.service';

export async function PUT(request: Request, { params }: KeyContext<'key'>) {
  return asStaff(async () => {
    const key = decodeSegment((await params).key);
    const body = await readBody(request);
    const name = typeof body.name === 'string' ? body.name : '';
    const updated = await renameCustomShop(key, name);
    return updated
      ? ok({ key: updated.key })
      : notFound('Seção não encontrada');
  });
}

export async function DELETE(_request: Request, { params }: KeyContext<'key'>) {
  return asStaff(async () => {
    const key = decodeSegment((await params).key);
    return (await deleteCustomShop(key))
      ? ok({ success: true })
      : notFound('Seção não encontrada');
  });
}
