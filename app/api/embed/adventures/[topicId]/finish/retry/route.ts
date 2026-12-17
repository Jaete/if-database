import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
} from '@/lib/adventureHttp';
import { resolveAdventureActor } from '@/services/adventure.service';
import { retryXpEmbed } from '@/services/adventureAdmin.service';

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
    return NextResponse.json(
      await retryXpEmbed(topicId, await resolveAdventureActor())
    );
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure retry error');
  }
}
