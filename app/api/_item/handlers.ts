import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getAuthorizedSession } from '@/services/auth.service';
import { stripUnsafeKeys } from '@/lib/sanitize';
import { ItemInputError } from '@/lib/itemCatalog';
import { ItemConflictError } from '@/services/itemCatalog.service';

/**
 * Peças comuns das rotas de itens, efeitos e categorias: a guarda de staff, a
 * leitura do corpo e a tradução dos erros de regra em HTTP.
 *
 * A pasta se chama `_item` com underline para o App Router não tratá-la como
 * um segmento de rota.
 */

export type KeyContext<K extends string> = {
  params: Promise<Record<K, string>>;
};

/** Escrita exige sessão de admin ou editor; leitura é aberta. */
export async function denyIfNotStaff() {
  const session = await getAuthorizedSession();
  if (!session || (session.role !== 'admin' && session.role !== 'editor')) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }
  return null;
}

export async function isStaffReader() {
  const session = await getAuthorizedSession();
  return !!session && (session.role === 'admin' || session.role === 'editor');
}

/** Corpo JSON como objeto sem chaves perigosas; corpo inválido vira 400. */
export async function readBody(
  request: Request
): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ItemInputError('Corpo da requisição inválido.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ItemInputError('Corpo da requisição inválido.');
  }
  return stripUnsafeKeys(body as Record<string, unknown>);
}

/** Segmento da URL já decodificado (a chave de categoria tem `:`). */
export const decodeSegment = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export const notFound = (label: string) =>
  NextResponse.json({ error: label }, { status: 404 });

export function failure(error: unknown) {
  if (error instanceof ItemInputError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof ItemConflictError) {
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details },
      { status: error.status }
    );
  }
  // Chave duplicada do Mongo (slug ou chave de efeito já usados).
  if (
    error &&
    typeof error === 'object' &&
    (error as { code?: number }).code === 11000
  ) {
    return NextResponse.json(
      { error: 'Já existe um registro com esse nome.' },
      { status: 409 }
    );
  }
  console.error('Item route error:', error);
  return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
}

/** Casca das rotas de escrita: guarda de staff, banco e tradução de erros. */
export async function asStaff(
  run: () => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    const denied = await denyIfNotStaff();
    if (denied) return denied;
    await connectDB();
    return await run();
  } catch (error) {
    return failure(error);
  }
}

export const ok = <T>(data: T) => NextResponse.json(data);
