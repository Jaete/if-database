import { isSameOrigin } from '@/lib/alertObsidianHttp';
import { connectDB } from '@/lib/db';
import { createFixedWindowLimiter } from '@/lib/fixedWindowLimiter';
import { cancelPairing, createPairing } from '@/services/alertChannels.service';
import { getProvenForumUser } from '@/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createFixedWindowLimiter(10, 60_000);

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// Same-origin only (the app itself): no CORS headers on purpose.
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: 'Origem recusada.' }, 403);
  try {
    const forumUserId = await getProvenForumUser();
    if (forumUserId === null) {
      return json({ error: 'Entre pelo fórum para parear um aparelho.' }, 401);
    }
    if (!limiter.hit(String(forumUserId))) {
      return json({ error: 'Muitas tentativas. Aguarde um minuto.' }, 429);
    }
    await connectDB();
    const { code, expiresAt } = await createPairing(forumUserId);
    return json({ code, expiresAt: expiresAt.toISOString() });
  } catch (error) {
    console.error('[alerts] pairing code', (error as Error).name);
    return json({ error: 'Erro interno' }, 500);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return json({ error: 'Origem recusada.' }, 403);
  try {
    const forumUserId = await getProvenForumUser();
    if (forumUserId === null) return json({ error: 'Não autenticado' }, 401);
    if (!limiter.hit(String(forumUserId))) {
      return json({ error: 'Muitas tentativas. Aguarde um minuto.' }, 429);
    }
    await connectDB();
    await cancelPairing(forumUserId);
    return json({ ok: true });
  } catch (error) {
    console.error('[alerts] pairing cancel', (error as Error).name);
    return json({ error: 'Erro interno' }, 500);
  }
}
