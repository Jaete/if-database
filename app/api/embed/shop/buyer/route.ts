import { NextRequest, NextResponse } from 'next/server';
import { parseForumUserId } from '@/lib/accountVault';
import { connectDB } from '@/lib/db';
import { getEmbedSession } from '@/services/embedAuth.service';
import { getShopBuyer } from '@/services/shopBuyer.service';

/**
 * Which sheet the reader buys with in the forum shop. Same origin only (no CORS
 * headers), answered to the embed session of the account the forum says is
 * logged in (`expect`).
 */

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

export async function GET(request: NextRequest) {
  try {
    const session = await getEmbedSession();
    if (!session) {
      return json({ error: 'Não autorizado', code: 'unauthenticated' }, 401);
    }
    const expect = parseForumUserId(request.nextUrl.searchParams.get('expect'));
    if (expect !== session.forumUserId) {
      return json({ error: 'Outra conta', code: 'other-account' }, 409);
    }
    await connectDB();
    return json(await getShopBuyer(session.forumUserId));
  } catch (error) {
    console.error('Shop buyer error:', error);
    return json({ error: 'Erro interno', code: 'internal' }, 500);
  }
}
