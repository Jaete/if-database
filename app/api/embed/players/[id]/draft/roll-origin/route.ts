import { NextRequest } from 'next/server';
import { rollOrigin } from '@/services/creation.service';
import { creationRoute } from '../../_creation';

export const dynamic = 'force-dynamic';

// 1d10 da cidade de origem, uma vez só: repetir devolve o mesmo resultado.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return creationRoute(request, params, { write: true }, (id, actor) =>
    rollOrigin(id, actor)
  );
}
