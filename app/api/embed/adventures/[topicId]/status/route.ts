import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { forumCorsOptions, forumCorsResponse } from '@/lib/cors';
import { getAdventureView, parseTopicId } from '@/services/adventure.service';

// Public, cookie-less status for the forum's [finalizar-aventura] button.
// CORS is restricted to FORUM_ORIGIN (same helper as app/api/auth/forum/*).
export const dynamic = 'force-dynamic';

const METHODS = 'GET, OPTIONS';

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'), METHODS);
}

export async function GET(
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
  try {
    await connectDB();
    const adv = await getAdventureView(topicId);
    if (!adv) return forumCorsResponse({ exists: false }, origin, 200, METHODS);
    return forumCorsResponse(
      {
        exists: true,
        status: adv.status,
        ...(adv.finishedAt ? { finishedAt: adv.finishedAt } : {}),
      },
      origin,
      200,
      METHODS
    );
  } catch (error) {
    console.error('Adventure status error:', error);
    return forumCorsResponse({ error: 'Erro interno' }, origin, 500, METHODS);
  }
}
