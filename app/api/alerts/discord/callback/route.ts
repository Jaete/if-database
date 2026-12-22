import type { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { discordAdapter, DiscordError } from '@/lib/alertChannels/discord';
import {
  STATE_COOKIE,
  STATE_COOKIE_PATH,
  verifyOAuthState,
} from '@/lib/alertChannels/discordState';
import { connectLimit } from '@/lib/alertHttp';
import { getProvenForumUser } from '@/services/auth.service';
import { connectDiscordChannel } from '@/services/alertChannels.service';
import { redirectTo } from '@/services/forumSession.service';

export const dynamic = 'force-dynamic';

/** Value of `/avisos?discord=`. */
type TResult =
  | 'conectado'
  | 'conectado-fora-do-servidor'
  | 'cancelado'
  | 'estado-invalido'
  | 'sessao'
  | 'indisponivel'
  | 'muitas-tentativas'
  | 'erro';

async function link(request: NextRequest): Promise<TResult> {
  const forumUserId = await getProvenForumUser();
  if (forumUserId === null) return 'sessao';
  const { searchParams } = request.nextUrl;
  const cookie = request.cookies.get(STATE_COOKIE)?.value;
  if (!verifyOAuthState(cookie, searchParams.get('state'), forumUserId)) {
    return 'estado-invalido';
  }
  if (searchParams.get('error')) return 'cancelado';
  const code = searchParams.get('code');
  if (!code) return 'erro';
  const discord = discordAdapter();
  if (!discord.available()) return 'indisponivel';
  // Counted apart from the starts.
  if (!connectLimit.hit(`link:${forumUserId}`)) return 'muitas-tentativas';

  const identity = await discord.identify(code);
  await connectDB();
  await connectDiscordChannel(forumUserId, identity);
  // Linked either way: mentions start working once they join the server.
  return (await discord.isMember(identity.userId)) === false
    ? 'conectado-fora-do-servidor'
    : 'conectado';
}

export async function GET(request: NextRequest) {
  let result: TResult;
  try {
    result = await link(request);
  } catch (error) {
    const code =
      error instanceof DiscordError
        ? error.code
        : ((error as { name?: string })?.name ?? 'error');
    console.warn(`[alerts] discord callback ${code}`);
    result = 'erro';
  }
  const response = redirectTo(`/avisos?discord=${result}`);
  response.cookies.set(STATE_COOKIE, '', {
    path: STATE_COOKIE_PATH,
    maxAge: 0,
  });
  return response;
}
