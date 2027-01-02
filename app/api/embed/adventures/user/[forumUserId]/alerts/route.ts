import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { forumCorsOptions, forumCorsResponse } from '@/lib/cors';
import { createFixedWindowLimiter } from '@/lib/fixedWindowLimiter';
import { getAlertStateForUser } from '@/services/adventureAlerts.service';
import { getSheetAlertStateForUser } from '@/services/sheetAlerts.service';

// Public, cookie-less: the alerts of one forum user, who is already public on
// the forum. CORS is restricted to FORUM_ORIGIN like the neighbour routes.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const METHODS = 'GET, OPTIONS';
const LIMIT_PER_MINUTE = 60;
const limiter = createFixedWindowLimiter(LIMIT_PER_MINUTE, 60_000);

const clientIp = (request: NextRequest) =>
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
  request.headers.get('x-real-ip') ||
  'unknown';

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'), METHODS);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ forumUserId: string }> }
) {
  const origin = request.headers.get('origin');
  const respond = (body: unknown, status = 200) => {
    const res = forumCorsResponse(body, origin, status, METHODS);
    res.headers.set('Cache-Control', 'no-store');
    return res;
  };
  const raw = (await params).forumUserId;
  if (!/^[1-9]\d{0,8}$/.test(raw)) {
    return respond({ error: 'Usuário inválido.' }, 400);
  }
  if (!limiter.hit(clientIp(request))) {
    const res = respond({ error: 'Muitas requisições.' }, 429);
    res.headers.set('Retry-After', '30');
    return res;
  }
  try {
    await connectDB();
    const [adventures, sheets] = await Promise.all([
      getAlertStateForUser(Number(raw)),
      getSheetAlertStateForUser(Number(raw)),
    ]);
    return respond({
      live: adventures.live || sheets.live,
      alerts: [...sheets.alerts, ...adventures.alerts],
    });
  } catch (error) {
    console.error('Adventure alerts error:', error);
    return respond({ error: 'Erro interno' }, 500);
  }
}
