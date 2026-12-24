// The caller's own deck. The account always comes from the session, never from
// the request, so nobody can name somebody else's deck.
import { NextResponse } from 'next/server';
import { isSameOrigin } from '@/lib/embedRequest';
import { createFixedWindowLimiter } from '@/lib/fixedWindowLimiter';
import { BodyTooLargeError, readLimitedText } from '@/lib/readLimited';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  findAccountId,
  getAccountDeck,
  saveAccountDeck,
} from '@/services/cardDeck.service';

export const dynamic = 'force-dynamic';

const writeLimit = createFixedWindowLimiter(30, 60_000);
const MAX_BODY = 16_000;

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

const unauthorized = () => json({ error: 'Não autenticado' }, 401);

const accountId = async () => {
  const session = await getAuthorizedSession();
  return session ? findAccountId(session.username) : null;
};

const failure = (label: string, error: unknown) => {
  console.error(`[taverna/deck] ${label}`, error);
  return json({ error: 'Erro interno do servidor' }, 500);
};

// GET → { deck, saved, collection, dropped, owner }
export async function GET() {
  try {
    const userId = await accountId();
    return userId ? json(await getAccountDeck(userId)) : unauthorized();
  } catch (error) {
    return failure('GET', error);
  }
}

// PUT { deck, owner } → { deck } | 400 | 409 (another account) { error, issues }
export async function PUT(request: Request) {
  try {
    if (!isSameOrigin(request)) return json({ error: 'Origem inválida' }, 403);
    const userId = await accountId();
    if (!userId) return unauthorized();
    if (!writeLimit.hit(String(userId))) {
      return json({ error: 'Muitas tentativas. Aguarde um pouco.' }, 429);
    }

    let body: { deck?: unknown; owner?: unknown } | null = null;
    try {
      body = JSON.parse(await readLimitedText(request, MAX_BODY));
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        return json({ error: 'Pedido grande demais.' }, 413);
      }
      if (!(error instanceof SyntaxError)) throw error;
    }
    if (!body) return json({ error: 'Pedido inválido.' }, 400);

    const result = await saveAccountDeck(userId, body.deck, body.owner);
    if (result.ok) return json({ deck: result.deck });
    const { issues } = result;
    return json(
      { error: issues[0].message, issues },
      issues[0].code === 'otherAccount' ? 409 : 400
    );
  } catch (error) {
    return failure('PUT', error);
  }
}
