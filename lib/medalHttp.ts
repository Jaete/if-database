/** Shared by the medal routes: who is calling, bodies and errors. */
import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getAuthorizedSession } from '@/services/auth.service';
import { getEmbedSession } from '@/services/embedAuth.service';
import { MedalError, type IMedalActor } from '@/services/medal.service';
import { isSameOrigin } from './embedRequest';
import { BodyTooLargeError, readLimitedText } from './readLimited';

const BODY_LIMIT = 16 * 1024;

export const medalJson = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

function errorResponse(error: unknown) {
  if (error instanceof MedalError) {
    return medalJson({ error: error.message }, error.status);
  }
  if (error instanceof BodyTooLargeError) {
    return medalJson({ error: 'O envio é grande demais.' }, 413);
  }
  console.error('Medal route error:', error);
  return medalJson({ error: 'Erro interno' }, 500);
}

const isWrite = (request: Request) => request.method !== 'GET';

/**
 * Runs a medal handler with the caller: the app session or the embed one. The
 * role comes fresh from the database; the service refuses who may not. Writes
 * also need the request to come from the app itself.
 */
export async function withMedalActor(
  request: Request,
  kind: 'app' | 'embed',
  handler: (actor: IMedalActor | null) => Promise<unknown>,
  status = 200
): Promise<NextResponse> {
  try {
    if (isWrite(request) && !isSameOrigin(request)) {
      return medalJson({ error: 'Origem inválida' }, 403);
    }
    await connectDB();
    const session =
      kind === 'app' ? await getAuthorizedSession() : await getEmbedSession();
    return medalJson(await handler(session), status);
  } catch (error) {
    return errorResponse(error);
  }
}

/** The JSON body, capped in bytes; `{}` when it is not an object. */
export async function readMedalBody(
  request: Request,
  limit = BODY_LIMIT
): Promise<Record<string, unknown>> {
  const text = await readLimitedText(request, limit);
  try {
    const body: unknown = JSON.parse(text);
    return body && typeof body === 'object'
      ? (body as Record<string, unknown>)
      : {};
  } catch {
    throw new MedalError('Envio inválido.', 400);
  }
}

const first = (value: string | null) => value?.split(',')[0]?.trim() || '';

/** The public origin of the app (behind the proxy `request.url` is internal). */
export function publicOrigin(request: Request): string {
  const url = new URL(request.url);
  const host =
    first(request.headers.get('x-forwarded-host')) ||
    first(request.headers.get('host')) ||
    url.host;
  const proto =
    first(request.headers.get('x-forwarded-proto')) ||
    url.protocol.replace(':', '');
  return `${proto}://${host}`;
}
