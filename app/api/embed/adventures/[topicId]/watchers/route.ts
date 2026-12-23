import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  adminJson,
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
} from '@/lib/adventureHttp';
import { resolveAdventureActor } from '@/services/adventure.service';
import {
  addWatchers,
  removeWatcher,
  searchPlayers,
} from '@/services/adventureWatchers.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    await connectDB();
    const players = await searchPlayers(
      topicId,
      await resolveAdventureActor(),
      request.nextUrl.searchParams.get('q') ?? ''
    );
    return adminJson({ players });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure player search error');
  }
}

async function handle(
  request: NextRequest,
  { params }: Ctx,
  action: (
    topicId: number,
    body: { forumUserId?: unknown; forumUserIds?: unknown },
    actor: Awaited<ReturnType<typeof resolveAdventureActor>>
  ) => ReturnType<typeof removeWatcher>
) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const body = await request.json().catch(() => ({}));
    await connectDB();
    const adventure = await action(
      topicId,
      body ?? {},
      await resolveAdventureActor()
    );
    return NextResponse.json({ adventure });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure watchers error');
  }
}

const idOf = (value: unknown) => (typeof value === 'number' ? value : 0);

export const POST = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, (topicId, body, actor) =>
    addWatchers(
      topicId,
      Array.isArray(body.forumUserIds) ? body.forumUserIds.map(idOf) : [],
      actor
    )
  );

export const DELETE = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, (topicId, body, actor) =>
    removeWatcher(topicId, idOf(body.forumUserId), actor)
  );
