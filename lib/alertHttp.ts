/** Guard, limits and public shapes of the `/api/alerts` management routes. */
import { NextResponse } from 'next/server';
import {
  getProvenForumUser,
  getSessionFromCookie,
} from '@/services/auth.service';
import { AlertChannelError } from '@/services/alertChannels.service';
import type { IAlertChannelTarget } from './alertChannels/types';
import { isSameOrigin } from './embedRequest';
import { createFixedWindowLimiter } from './fixedWindowLimiter';

const MINUTE = 60_000;

export const readLimit = createFixedWindowLimiter(60, MINUTE);
export const writeLimit = createFixedWindowLimiter(30, MINUTE);
/** Keyed by account: the test is posted where everyone reads. */
export const testLimit = createFixedWindowLimiter(3, 10 * MINUTE);
/** Each link calls Discord, so it is limited per account. */
export const connectLimit = createFixedWindowLimiter(10, 10 * MINUTE);

export const alertJson = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

export const tooMany = () =>
  alertJson({ error: 'Muitas tentativas. Aguarde um pouco.' }, 429);

/** The proven forum account, or the 401/403 to answer with. */
export async function requireProvenUser(): Promise<number | NextResponse> {
  const forumUserId = await getProvenForumUser();
  if (forumUserId !== null) return forumUserId;
  return (await getSessionFromCookie())
    ? alertJson({ error: 'conta não confirmada' }, 403)
    : alertJson({ error: 'Não autenticado' }, 401);
}

/** `requireProvenUser` plus the CSRF check and the write limit. */
export async function requireProvenWriter(
  request: Request
): Promise<number | NextResponse> {
  if (!isSameOrigin(request)) {
    return alertJson({ error: 'Origem inválida' }, 403);
  }
  const user = await requireProvenUser();
  if (typeof user !== 'number') return user;
  return writeLimit.hit(String(user)) ? user : tooMany();
}

export function alertErrorResponse(error: unknown, label: string) {
  if (error instanceof AlertChannelError) {
    return error.code === 'not-found'
      ? alertJson({ error: 'Canal não encontrado.' }, 404)
      : alertJson({ error: 'Limite de canais atingido.' }, 409);
  }
  console.error(
    `[alerts] ${label}`,
    (error as { code?: unknown; name?: unknown })?.code ??
      (error as { name?: unknown })?.name ??
      'error'
  );
  return alertJson({ error: 'Erro interno' }, 500);
}

/** Only what the screen needs: never ids of the provider nor token hashes. */
export const publicChannel = (channel: IAlertChannelTarget) => ({
  id: String(channel._id),
  type: channel.type,
  status: channel.status,
  kinds: channel.kinds,
  mutedTopicIds: channel.mutedTopicIds,
  lastError: channel.lastError ?? null,
  createdAt: channel.createdAt,
  ...(channel.discord
    ? { discord: { username: channel.discord.username } }
    : {}),
  ...(channel.obsidian
    ? {
        obsidian: {
          deviceName: channel.obsidian.deviceName,
          lastSeenAt: channel.obsidian.lastSeenAt ?? null,
        },
      }
    : {}),
});
