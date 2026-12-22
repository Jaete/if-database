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
  addWatcher,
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
  action: typeof addWatcher
) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const body = await request.json().catch(() => ({}));
    await connectDB();
    const adventure = await action(
      topicId,
      typeof body?.forumUserId === 'number' ? body.forumUserId : 0,
      await resolveAdventureActor()
    );
    return NextResponse.json({ adventure });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure watchers error');
  }
}

export const POST = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, addWatcher);

export const DELETE = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, removeWatcher);
