import { NextRequest } from 'next/server';
import { answerEvolution, getOrigin } from '@/services/creation.service';
import { creationRoute } from '../../_creation';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

// GET  → origem, oferta e resposta (dona ou staff, em qualquer estado).
// POST → `{ accept }`: aceita ou recusa a evolução oferecida.
export async function GET(request: NextRequest, { params }: Ctx) {
  return creationRoute(request, params, { write: false }, (id, actor) =>
    getOrigin(id, actor)
  );
}

export async function POST(request: NextRequest, { params }: Ctx) {
  return creationRoute(request, params, { write: true }, async (id, actor) =>
    answerEvolution(id, await request.json().catch(() => ({})), actor)
  );
}
