import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
} from '@/lib/adventureHttp';
import { parseOverrides } from '@/lib/adventure';
import {
  finishAdventure,
  resolveAdventureActor,
} from '@/services/adventure.service';

export const dynamic = 'force-dynamic';

/** Body: { xpAll: number, overrides?: { [playerId]: number } }. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const body = await request.json().catch(() => ({}));
    // JSON.parse makes `__proto__` an own key: refuse any non-id key.
    const overrides = parseOverrides(body?.overrides);
    if (!overrides) {
      return NextResponse.json(
        { error: 'Ajuste de XP inválido.' },
        { status: 400 }
      );
    }
    await connectDB();
    const summary = await finishAdventure(
      topicId,
      await resolveAdventureActor(),
      {
        xpAll: typeof body?.xpAll === 'number' ? body.xpAll : Number.NaN,
        overrides,
      }
    );
    return NextResponse.json(summary);
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure finish error');
  }
}
