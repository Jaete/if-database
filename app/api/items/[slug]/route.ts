import {
  removeItem,
  updateItemFromInput,
} from '@/services/itemCatalog.service';
import {
  asStaff,
  decodeSegment,
  notFound,
  ok,
  readBody,
  type KeyContext,
} from '@/app/api/_item/handlers';

type Context = KeyContext<'slug'>;

export async function PUT(request: Request, { params }: Context) {
  return asStaff(async () => {
    const slug = decodeSegment((await params).slug);
    const updated = await updateItemFromInput(slug, await readBody(request));
    return updated ? ok({ slug }) : notFound('Item não encontrado');
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return asStaff(async () => {
    const slug = decodeSegment((await params).slug);
    const result = await removeItem(slug);
    return result
      ? ok({ success: true, result })
      : notFound('Item não encontrado');
  });
}
