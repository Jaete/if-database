import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  PortalConflictError,
  PortalEditorError,
  PortalNotFoundError,
  PortalValidationError,
} from '@/services/portal.service';
import ImageModel from '@/db/images/images';
import { connectDB } from '@/lib/db';
import { collectPortalImageIds } from '@/lib/portalImages';
import type { IPortalError } from '@/lib/portalValidate';
import { canEditPortal, isPortalOwner } from '@/lib/portalAccess';
import { isSameOrigin } from '@/lib/embedRequest';
import { stripUnsafeKeys } from '@/lib/sanitize';
import { PORTAL_JSON_MAX } from '@/lib/portalLimits';

export type PortalSession = NonNullable<
  Awaited<ReturnType<typeof getAuthorizedSession>>
>;

// The JSON envelope ({ content, rev }) weighs a little more than the content.
const BODY_MAX = PORTAL_JSON_MAX + 1024;

/** 401/403 response, or the authorized session. `owner` restricts to owners. */
export async function guard(
  owner = false
): Promise<PortalSession | NextResponse> {
  const session = await getAuthorizedSession();
  if (!session) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  }
  const allowed = owner ? isPortalOwner(session) : await canEditPortal(session);
  if (!allowed) {
    return NextResponse.json({ error: 'Sem acesso' }, { status: 403 });
  }
  return session;
}

/** Cookie auth is ambient: the Origin check is what stops CSRF. */
export function requireSameOrigin(request: NextRequest): NextResponse | null {
  return isSameOrigin(request)
    ? null
    : NextResponse.json({ error: 'Origem inválida' }, { status: 403 });
}

const bad = (message: string, status = 400) =>
  NextResponse.json({ error: message }, { status });

/** Parsed JSON object (unsafe keys stripped), or the refusal to return. */
export async function readJsonObject(
  request: NextRequest
): Promise<Record<string, unknown> | NextResponse> {
  const length = request.headers.get('content-length');
  if (length !== null && Number(length) > BODY_MAX) {
    return bad('O conteúdo passa de 200 KB.', 413);
  }
  const text = await request.text().catch(() => null);
  if (text === null) return bad('Pedido inválido.');
  if (text.length > BODY_MAX) return bad('O conteúdo passa de 200 KB.', 413);
  let raw: unknown;
  try {
    raw = stripUnsafeKeys(JSON.parse(text) as unknown);
  } catch {
    return bad('Pedido inválido.');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return bad('Pedido inválido.');
  }
  return raw as Record<string, unknown>;
}

export const readRev = (body: Record<string, unknown>): number | null =>
  typeof body.rev === 'number' && Number.isInteger(body.rev) && body.rev >= 0
    ? body.rev
    : null;

export const badRev = () => bad('Informe a revisão (rev) vista pelo editor.');

/**
 * One error per place that cites an uploaded image that no longer exists: it
 * would publish a broken picture.
 */
export async function missingImageErrors(
  content: unknown
): Promise<IPortalError[]> {
  const cited = collectPortalImageIds(content);
  if (cited.size === 0) return [];
  await connectDB();
  const ids = [...cited.keys()];
  const existing = new Set(
    (
      await ImageModel.find({ _id: { $in: ids } })
        .select('_id')
        .lean<{ _id: unknown }[]>()
    ).map((doc) => String(doc._id).toLowerCase())
  );
  return ids
    .filter((id) => !existing.has(id.toLowerCase()))
    .flatMap((id) =>
      (cited.get(id) ?? []).map((path) => ({
        path,
        message: 'Essa imagem não existe mais. Envie de novo.',
      }))
    );
}

/** Maps the service errors to responses; anything else is a 500. */
export function portalFailure(error: unknown): NextResponse {
  if (error instanceof PortalConflictError) {
    return NextResponse.json(
      { error: error.message, current: error.current },
      { status: 409 }
    );
  }
  if (error instanceof PortalValidationError) {
    return NextResponse.json(
      { error: error.message, errors: error.errors },
      { status: 400 }
    );
  }
  if (error instanceof PortalNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  if (error instanceof PortalEditorError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.code === 'duplicate' ? 409 : 404 }
    );
  }
  console.error('Portal error:', error);
  return NextResponse.json(
    { error: 'Erro interno do servidor' },
    { status: 500 }
  );
}
