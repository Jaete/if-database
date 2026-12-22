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
  addWatcherAdmin,
  removeWatcherAdmin,
  searchPlayersAdmin,
} from '@/services/adventureAdmin.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const access = await requireAdventureAdmin({ write: true });
    if (access instanceof NextResponse) return access;
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const q = request.nextUrl.searchParams.get('q') ?? '';
    return adminJson({
      players: await searchPlayersAdmin(topicId, access.actor, q),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure player search error');
  }
}

async function handle(
  request: NextRequest,
  { params }: Ctx,
  action: typeof addWatcherAdmin
) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const access = await requireAdventureAdmin({ write: true });
    if (access instanceof NextResponse) return access;
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const body = await request.json().catch(() => ({}));
    const forumUserId = body?.forumUserId;
    if (typeof forumUserId !== 'number') {
      return adminJson({ error: 'Jogador inválido.' }, { status: 400 });
    }
    return adminJson({
      adventure: await action(topicId, forumUserId, access.actor),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure watchers error');
  }
}

export const POST = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, addWatcherAdmin);

export const DELETE = (request: NextRequest, ctx: Ctx) =>
  handle(request, ctx, removeWatcherAdmin);
