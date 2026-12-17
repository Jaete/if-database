import { NextResponse } from 'next/server';
import { AdventureError, parseTopicId } from '@/services/adventure.service';
import type { IAdventureActor } from '@/services/adventure.service';
import {
  resolveAppAdventureActor,
  type IAdventureReader,
} from '@/services/adventureAdmin.service';
import { isSameOrigin } from './embedRequest';

/** Shared error mapping of the adventure routes. */
export function adventureErrorResponse(error: unknown, label: string) {
  if (error instanceof AdventureError) {
    return NextResponse.json(
      // `error` goes last so `data` can never overwrite the message.
      { ...(error.data ?? {}), error: error.message },
      { status: error.status }
    );
  }
  console.error(`${label}:`, error);
  return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
}

export const badOrigin = () =>
  NextResponse.json({ error: 'Origem inválida' }, { status: 403 });

export const badTopic = () =>
  NextResponse.json({ error: 'Tópico inválido.' }, { status: 400 });

export { isSameOrigin, parseTopicId };

/** JSON response that no cache may keep (admin data, per-session). */
export const adminJson = (body: unknown, init?: { status?: number }) =>
  NextResponse.json(body, {
    ...init,
    headers: { 'Cache-Control': 'no-store' },
  });

const refuse = (error: string, status: number) =>
  NextResponse.json(
    { error },
    { status, headers: { 'Cache-Control': 'no-store' } }
  );

/**
 * Guard of the app's admin routes: the response to return (401/403) or who is
 * calling. Writes need a forum-linked admin; reads work for any admin.
 */
export async function requireAdventureAdmin(options: {
  write: boolean;
}): Promise<
  { actor: IAdventureActor | null; reader: IAdventureReader } | NextResponse
> {
  const { actor, session, reason } = await resolveAppAdventureActor();
  if (reason === 'anonymous') return refuse('Não autenticado', 401);
  if (reason === 'denied' || !session) return refuse('Sem acesso', 403);
  if (options.write && !actor) {
    return refuse('Vincule sua conta do fórum para alterar aventuras.', 403);
  }
  return {
    actor,
    reader: {
      role: session.role,
      username: session.username,
      ...(session.forumUserId !== undefined
        ? { forumUserId: session.forumUserId }
        : {}),
    },
  };
}
