import { NextRequest } from 'next/server';
import { chooseOrigin } from '@/services/creation.service';
import { creationRoute } from '../../_creation';

export const dynamic = 'force-dynamic';

// `{ slug }`: a cidade escolhida no lugar do dado (nunca a décima face).
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return creationRoute(request, params, { write: true }, async (id, actor) =>
    chooseOrigin(id, await request.json().catch(() => ({})), actor)
  );
}
