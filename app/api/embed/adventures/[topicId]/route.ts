import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  canCreateAdventure,
  canEditAdventure,
  canReopenAdventure,
} from '@/lib/adventure';
import {
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
} from '@/lib/adventureHttp';
import {
  createAdventure,
  findAdventureNarrator,
  getAdventureView,
  resolveAdventureActor,
} from '@/services/adventure.service';

/**
 * The adventure of a forum topic. GET is public; the flags are computed on the
 * server for whoever has a session (role re-read from the database).
 */

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    await connectDB();
    const actor = await resolveAdventureActor();
    const narrator = await findAdventureNarrator(topicId);
    const canEdit = canEditAdventure(
      actor,
      narrator === null ? null : { narratorForumUserId: narrator }
    );
    const adventure = await getAdventureView(topicId, {
      includeErrors: canEdit,
    });
    return NextResponse.json({
      adventure,
      me: actor
        ? { forumUserId: actor.forumUserId, username: actor.username }
        : null,
      canCreate: !adventure && canCreateAdventure(actor),
      canEdit,
      canFinish: canEdit && adventure?.status === 'active',
      isAdmin: canReopenAdventure(actor),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure read error');
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    await connectDB();
    const { view, created } = await createAdventure(
      topicId,
      await resolveAdventureActor()
    );
    return NextResponse.json(
      { adventure: view },
      { status: created ? 201 : 200 }
    );
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure create error');
  }
}
