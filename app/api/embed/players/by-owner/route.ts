import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { forumCorsOptions, forumCorsResponse } from '@/lib/cors';
import { getSheetsByForumUsers } from '@/services/player.service';

// Public, cookie-less lookup for the "Ver ficha" button on forum posts: the
// sheets of the accounts that posted on the page. CORS is restricted to
// FORUM_ORIGIN.
export const dynamic = 'force-dynamic';

const METHODS = 'GET, OPTIONS';
// A topic page shows far fewer authors than this.
const MAX_IDS = 50;

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'), METHODS);
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get('origin');
  const ids = (request.nextUrl.searchParams.get('ids') ?? '')
    .split(',')
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, MAX_IDS);
  try {
    await connectDB();
    const sheets = await getSheetsByForumUsers(ids);
    return forumCorsResponse(sheets, origin, 200, METHODS);
  } catch (error) {
    console.error('Sheets by owner error:', error);
    return forumCorsResponse({ error: 'Erro interno' }, origin, 500, METHODS);
  }
}
