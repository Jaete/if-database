import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  getCatalog,
  createItemFromInput,
} from '@/services/itemCatalog.service';
import {
  asStaff,
  failure,
  isStaffReader,
  ok,
  readBody,
} from '@/app/api/_item/handlers';

/**
 * O catálogo: itens da loja, categorias e efeitos. Leitura aberta; curadoria,
 * avisos e origem só chegam para a staff.
 */
export async function GET() {
  try {
    await connectDB();
    return NextResponse.json(await getCatalog(await isStaffReader()));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  return asStaff(async () => {
    const created = await createItemFromInput(await readBody(request));
    return ok({ slug: created.slug });
  });
}
