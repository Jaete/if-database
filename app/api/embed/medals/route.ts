import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { forumCorsOptions, forumCorsResponse } from '@/lib/cors';
import { publicOrigin } from '@/lib/medalHttp';
import { getMedalsByForumUsers } from '@/services/medal.service';

// Public, cookie-less lookup of the medals of the accounts that posted on a
// forum page. CORS is restricted to FORUM_ORIGIN.
export const dynamic = 'force-dynamic';

const METHODS = 'GET, OPTIONS';
const MAX_IDS = 50;

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'), METHODS);
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get('origin');
  const ids = (request.nextUrl.searchParams.get('ids') ?? '')
    .split(',')
    .map(Number)
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .slice(0, MAX_IDS);
  try {
    await connectDB();
    const medals = await getMedalsByForumUsers(ids, publicOrigin(request));
    return forumCorsResponse(medals, origin, 200, METHODS);
  } catch (error) {
    console.error('Medals by owner error:', error);
    return forumCorsResponse({ error: 'Erro interno' }, origin, 500, METHODS);
  }
}
