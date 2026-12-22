import { NextResponse } from 'next/server';
import { isSameOrigin } from '@/lib/embedRequest';
import { BodyTooLargeError, readLimitedText } from '@/lib/readLimited';
import { canEditCatalog } from '@/lib/roles';
import { stripUnsafeKeys } from '@/lib/sanitize';
import { getAuthorizedSession } from '@/services/auth.service';

export const routeError = (
  status: number,
  reason: string,
  message: string,
  extra: Record<string, unknown> = {}
) => NextResponse.json({ error: message, reason, ...extra }, { status });

/**
 * Guards shared by the race import routes: same origin, signed in, catalog
 * editor, bounded JSON object body. Returns the user and body or the response.
 */
export async function guardedJsonBody(
  request: Request,
  limit: number,
  tooLarge: string
): Promise<
  | { username: string; body: Record<string, unknown> }
  | { response: NextResponse }
> {
  if (!isSameOrigin(request)) {
    return { response: routeError(403, 'forbidden', 'Origem inválida.') };
  }
  const session = await getAuthorizedSession();
  if (!session) {
    return {
      response: routeError(401, 'unauthenticated', 'Entre para importar.'),
    };
  }
  if (!canEditCatalog(session.role)) {
    return { response: routeError(403, 'forbidden', 'Não autorizado') };
  }
  let text: string;
  try {
    text = await readLimitedText(request, limit);
  } catch (e) {
    if (e instanceof BodyTooLargeError) {
      return { response: routeError(413, 'too-large', tooLarge) };
    }
    throw e;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      response: routeError(400, 'bad-input', 'Corpo da requisição inválido.'),
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      response: routeError(400, 'bad-input', 'Corpo da requisição inválido.'),
    };
  }
  return {
    username: session.username ?? '',
    body: stripUnsafeKeys(parsed as Record<string, unknown>),
  };
}
