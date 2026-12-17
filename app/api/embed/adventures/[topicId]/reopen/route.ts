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
  reopenAdventure,
  resolveAdventureActor,
} from '@/services/adventure.service';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    await connectDB();
    const adventure = await reopenAdventure(
      topicId,
      await resolveAdventureActor()
    );
    return NextResponse.json({ adventure });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure reopen error');
  }
}
