import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
} from '@/lib/adventureHttp';
import {
  addParticipant,
  removeParticipant,
  resolveAdventureActor,
} from '@/services/adventure.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string }> };

async function handle(
  request: NextRequest,
  { params }: Ctx,
  action: typeof addParticipant
) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const body = await request.json().catch(() => ({}));
    await connectDB();
    const adventure = await action(
      topicId,
      typeof body?.playerId === 'string' ? body.playerId : '',
      await resolveAdventureActor()
    );
    return NextResponse.json({ adventure });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure participants error');
  }
}

export const POST = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, addParticipant);

export const DELETE = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, removeParticipant);
