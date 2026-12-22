import { NextRequest } from 'next/server';
import { forumCorsResponse, forumCorsOptions } from '@/lib/cors';
import { createFixedWindowLimiter } from '@/lib/fixedWindowLimiter';
import { clientIp } from '@/lib/clientIp';
import { generateNonce, signVerifyTicket } from '@/services/forumAuth.service';

// One call per login attempt (or per embed load without a stored cookie).
const perIp = createFixedWindowLimiter(30, 10 * 60_000);

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'));
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!perIp.hit(clientIp(request))) {
    return forumCorsResponse({ error: 'muitas_tentativas' }, origin, 429);
  }

  try {
    const { forumUserId } = await request.json();
    const id = Number(forumUserId);
    if (!Number.isInteger(id) || id <= 0) {
      return forumCorsResponse({ error: 'ID inválido' }, origin, 400);
    }

    const nonce = generateNonce();
    const ticket = signVerifyTicket(id, nonce);

    // O cliente escreve `nonce` no próprio campo de perfil e volta pelo
    // callback com `ticket`. O ticket carrega userId+nonce assinados.
    return forumCorsResponse({ nonce, ticket }, origin);
  } catch (error) {
    console.error('Forum verify-init error:', error);
    return forumCorsResponse(
      { error: 'Erro interno do servidor' },
      origin,
      500
    );
  }
}
