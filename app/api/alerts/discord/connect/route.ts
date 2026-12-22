import { NextResponse } from 'next/server';
import {
  discordAdapter,
  discordAuthorizeUrl,
  discordConfig,
} from '@/lib/alertChannels/discord';
import {
  createOAuthState,
  STATE_COOKIE,
  STATE_COOKIE_PATH,
  STATE_TTL_SECONDS,
} from '@/lib/alertChannels/discordState';
import {
  alertErrorResponse,
  connectLimit,
  requireProvenUser,
} from '@/lib/alertHttp';
import { redirectTo } from '@/services/forumSession.service';

export const dynamic = 'force-dynamic';

/** Browser navigation: starts the Discord consent. */
export async function GET(): Promise<NextResponse> {
  try {
    const forumUserId = await requireProvenUser();
    if (typeof forumUserId !== 'number') return forumUserId;
    const config = discordConfig();
    if (!config || !discordAdapter().available()) {
      return redirectTo('/avisos?discord=indisponivel');
    }
    if (!connectLimit.hit(String(forumUserId))) {
      return redirectTo('/avisos?discord=muitas-tentativas');
    }
    const { state, cookie } = createOAuthState(forumUserId);
    const response = redirectTo(discordAuthorizeUrl(config, state));
    response.cookies.set(STATE_COOKIE, cookie, {
      httpOnly: true,
      secure: config.appUrl.startsWith('https:'),
      // Lax: the return from discord.com is a cross-site navigation.
      sameSite: 'lax',
      path: STATE_COOKIE_PATH,
      maxAge: STATE_TTL_SECONDS,
    });
    return response;
  } catch (error) {
    return alertErrorResponse(error, 'discord connect');
  }
}
