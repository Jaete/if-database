import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  adventureErrorResponse,
  badTopic,
  parseTopicId,
} from '@/lib/adventureHttp';
import {
  listCandidates,
  resolveAdventureActor,
} from '@/services/adventure.service';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    await connectDB();
    const candidates = await listCandidates(
      topicId,
      await resolveAdventureActor()
    );
    return NextResponse.json({ candidates });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure candidates error');
  }
}
