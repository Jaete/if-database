import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { KitEditError } from '@/lib/classKitEdits';
import { isSameOrigin } from '@/lib/embedRequest';
import { canEditCatalog } from '@/lib/roles';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  saveClassKitEdit,
  type TKitEditRequest,
} from '@/services/classKitEdits.service';
import { getClassView } from '@/services/classView.service';

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

function parseBody(body: unknown): TKitEditRequest | null {
  const { action, target, field, value } = (body ?? {}) as Record<
    string,
    unknown
  >;
  if (typeof target !== 'string' || typeof field !== 'string') return null;
  if (action === 'set') return { action, target, field, value };
  return action === 'revert' ? { action, target, field } : null;
}

/**
 * One on-screen edit of a 2.0 class:
 * `{ action: 'set', target, field, value }` or
 * `{ action: 'revert', target, field }`. Answers with the new staff view.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    if (!isSameOrigin(request)) return fail('Origem inválida', 403);
    const session = await getAuthorizedSession();
    if (!session || !canEditCatalog(session.role)) {
      return fail('Não autorizado', 403);
    }
    const body = parseBody(await request.json().catch(() => null));
    if (!body) return fail('Pedido inválido', 400);

    await connectDB();
    const { slug } = await params;
    await saveClassKitEdit(slug, body, session.username);
    return NextResponse.json(await getClassView(slug));
  } catch (error) {
    if (error instanceof KitEditError) {
      return fail(error.message, error.status);
    }
    console.error('Class kit edit error:', error);
    return fail('Erro interno', 500);
  }
}
