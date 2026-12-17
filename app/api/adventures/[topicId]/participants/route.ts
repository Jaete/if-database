import { NextRequest, NextResponse } from 'next/server';
import {
  adminJson,
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
  requireAdventureAdmin,
} from '@/lib/adventureHttp';
import {
  addParticipantAdmin,
  removeParticipantAdmin,
} from '@/services/adventureAdmin.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string }> };

async function handle(
  request: NextRequest,
  { params }: Ctx,
  action: typeof addParticipantAdmin
) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const access = await requireAdventureAdmin({ write: true });
    if (access instanceof NextResponse) return access;
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const body = await request.json().catch(() => ({}));
    const playerId = body?.playerId;
    if (typeof playerId !== 'string' || !/^[0-9a-f]{24}$/i.test(playerId)) {
      return adminJson({ error: 'Ficha inválida.' }, { status: 400 });
    }
    return adminJson({
      adventure: await action(topicId, playerId, access.actor),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure participants error');
  }
}

export const POST = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, addParticipantAdmin);

export const DELETE = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, removeParticipantAdmin);
