import { createEffectFromInput } from '@/services/itemCatalog.service';
import { asStaff, ok, readBody } from '@/app/api/_item/handlers';

export async function POST(request: Request) {
  return asStaff(async () => {
    const created = await createEffectFromInput(await readBody(request));
    return ok({ key: created.key });
  });
}
