import { NextRequest } from 'next/server';
import { getHybridBuilderRows } from '@/services/creation.service';
import { creationRoute } from '../../_creation';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

// GET ?origins=a,b → as linhas da matriz dessas origens (só custo,
//       elegibilidade, requisitos e números) e as raças classificadas. Vazio
//       com as regras dormentes.
export async function GET(request: NextRequest, { params }: Ctx) {
  return creationRoute(request, params, { write: false }, (id, actor) =>
    getHybridBuilderRows(
      id,
      actor,
      request.nextUrl.searchParams.get('origins')?.split(',').filter(Boolean)
    )
  );
}
