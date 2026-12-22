import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { forumCorsOptions, forumCorsResponse } from '@/lib/cors';
import { createFixedWindowLimiter } from '@/lib/fixedWindowLimiter';
import { parseTopicId } from '@/services/adventure.service';
import {
  getPostWatchScheduler,
  hasActiveAdventure,
} from '@/services/adventurePostWatch.service';

// The forum script calls this after the user posts in an adventure topic. It
// only schedules a server-side read of the topic; no body, no cookies, and the
// reply never carries data. CORS is restricted to FORUM_ORIGIN.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const METHODS = 'POST, OPTIONS';
const LIMIT_PER_MINUTE = 30;

const limiter = createFixedWindowLimiter(LIMIT_PER_MINUTE, 60_000);

const clientIp = (request: NextRequest) =>
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
  request.headers.get('x-real-ip') ||
  'unknown';

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'), METHODS);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  const origin = request.headers.get('origin');
  const topicId = parseTopicId((await params).topicId);
  if (topicId === null) {
    return forumCorsResponse(
      { error: 'Tópico inválido.' },
      origin,
      400,
      METHODS
    );
  }
  if (!origin || origin !== process.env.FORUM_ORIGIN) {
    return forumCorsResponse({ error: 'Origem não permitida.' }, null, 403);
  }
  if (!limiter.hit(clientIp(request))) {
    return forumCorsResponse(
      { error: 'Muitas requisições.' },
      origin,
      429,
      METHODS
    );
  }
  try {
    await connectDB();
    if (!(await hasActiveAdventure(topicId))) {
      return forumCorsResponse({ accepted: false }, origin, 200, METHODS);
    }
    getPostWatchScheduler().poke(topicId);
    return forumCorsResponse({ accepted: true }, origin, 202, METHODS);
  } catch (error) {
    console.error('Adventure poke error:', error);
    return forumCorsResponse({ error: 'Erro interno' }, origin, 500, METHODS);
  }
}
