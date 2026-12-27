/**
 * Discord channel of the adventure alerts: REST only (the bot posts in one
 * server channel, mentioning who is concerned) plus the OAuth2 `identify` flow
 * that links an account. Errors leave this module only as codes, never with a
 * token in them.
 */
import { ADVENTURE_STARTED_TEXT } from '../alertText';
import { safeReturnPath } from '../safePath';
import { registerAlertAdapter } from './registry';
import type { AlertSendResult, IAlertBroadcast } from './types';

const API = 'https://discord.com/api/v10';
const AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const DEFAULT_FORUM_ORIGIN = 'https://isekaifantasy.forumbrasil.net';
const SUPPRESS_EMBEDS = 1 << 2;
/** Unknown channel, missing access, missing permissions. */
const CONFIG_CODES = [10003, 50001, 50013];
/** Unknown member / user: the account is not in the server. */
const ABSENT_CODES = [10007, 10013];
const MEMBER_CACHE_MS = 60_000;
const MEMBER_TIMEOUT_MS = 3_000;
const MAX_MENTIONS = 50;
const MAX_CONCURRENT = 2;
const TIMEOUT_MS = 10_000;

export interface IDiscordConfig {
  botToken: string;
  clientId: string;
  clientSecret: string;
  /** Public origin of this app, without trailing slash. */
  appUrl: string;
  /** The one channel the alerts are posted in. */
  channelId: string;
  /** Only for the membership check and the channel link. */
  guildId: string | null;
}

export interface IDiscordIdentity {
  userId: string;
  username: string;
}

export class DiscordError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'DiscordError';
  }
}

type Env = Record<string, string | undefined>;

const originOf = (value: string | undefined): string | null => {
  try {
    const url = new URL(value ?? '');
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    return url.protocol === 'https:' || (local && url.protocol === 'http:')
      ? url.origin
      : null;
  } catch {
    return null;
  }
};

const snowflake = (value: string | undefined) =>
  /^\d{1,25}$/.test(value?.trim() ?? '') ? value!.trim() : null;

/** Null while a required variable is missing: the channel is unavailable. */
export function discordConfig(env: Env = process.env): IDiscordConfig | null {
  const botToken = env.DISCORD_BOT_TOKEN?.trim();
  const clientId = env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = env.DISCORD_CLIENT_SECRET?.trim();
  const appUrl = originOf(env.APP_PUBLIC_URL?.trim());
  const channelId = snowflake(env.DISCORD_CHANNEL_ID);
  const guildId = snowflake(env.DISCORD_GUILD_ID);
  return botToken && clientId && clientSecret && appUrl && channelId
    ? { botToken, clientId, clientSecret, appUrl, channelId, guildId }
    : null;
}

export function discordChannelUrl(env: Env = process.env): string | null {
  const guild = snowflake(env.DISCORD_GUILD_ID);
  const channel = snowflake(env.DISCORD_CHANNEL_ID);
  return guild && channel
    ? `https://discord.com/channels/${guild}/${channel}`
    : null;
}

export function discordInviteUrl(env: Env = process.env): string | null {
  const value = env.DISCORD_INVITE_URL?.trim();
  return value?.startsWith('https://') ? value : null;
}

export const discordRedirectUri = (config: IDiscordConfig) =>
  `${config.appUrl}/api/alerts/discord/callback`;

export function discordAuthorizeUrl(
  config: IDiscordConfig,
  state: string
): string {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    scope: 'identify',
    redirect_uri: discordRedirectUri(config),
    state,
    // Never link silently from a visit started by someone else's page.
    prompt: 'consent',
  });
  return `${AUTHORIZE_URL}?${query}`;
}

/** One line of user-written text that Discord shows literally. */
export function escapeDiscord(value: string): string {
  return (
    value
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/[\\*_~`|>#<[\]()-]/g, '\\$&')
      // Zero-width space: no autolink nor server invite out of a name/title.
      .replace(/:\/\//g, ':\u200b//')
      .replace(/(discord(?:app)?)\.(?=gg|com)/gi, '$1.\u200b')
  );
}

const mention = (id: string) => `<@${id}>`;

export function discordContent(
  message: Omit<IAlertBroadcast, 'topicId' | 'dedupeKey'>,
  env: Env = process.env
): { content: string; users: string[] } {
  const origin = originOf(env.FORUM_ORIGIN?.trim()) ?? DEFAULT_FORUM_ORIGIN;
  const title = escapeDiscord(
    (message.topicTitle || 'Aventura').slice(0, 150).trim()
  );
  const sentence = escapeDiscord(message.sentence.slice(0, 600));
  const { state } = message;
  const about =
    state?.userId && snowflake(state.userId) ? state.userId : undefined;
  const others = [...new Set(message.mentions)]
    .filter((id) => snowflake(id) && id !== about)
    .slice(0, MAX_MENTIONS - 1);
  const tags = others.map(mention).join(' ');

  let tail = '';
  if (state?.kind === 'lastPlayer') {
    const name = escapeDiscord(state.name || 'um jogador');
    tail = about ? `${mention(about)}, só falta você!` : `Só falta ${name}!`;
  } else if (state?.kind === 'allPosted') {
    tail = about
      ? `${mention(about)}, todos os jogadores já postaram!`
      : 'Todos os jogadores já postaram.';
  }
  let lead = sentence ? `${sentence}.` : '';
  if (message.started) {
    const author = message.started.lastAuthor;
    lead = author
      ? `${ADVENTURE_STARTED_TEXT} A última postagem é de ${escapeDiscord(author)}.`
      : ADVENTURE_STARTED_TEXT;
  }
  const text = [lead, tail].filter(Boolean).join(' ');
  // Kept apart from "só falta você", which is addressed to one person.
  const line = !tags ? text : `${text}${about ? '\n' : ' '}${tags}`;
  const link = `${origin}${safeReturnPath(message.path)}`;
  return {
    // Discord refuses content over 2000 characters.
    content: `**${title}**: ${line}\n${link}`.slice(0, 2000),
    users: about ? [about, ...others] : others,
  };
}

const testContent = (userId: string) =>
  `${mention(userId)} teste dos avisos de aventura do IF Database. ` +
  'É neste canal que você vai ser marcado.';

interface IDiscordReply {
  status: number;
  body: Record<string, unknown>;
  headers: Headers;
}

export interface IDiscordAdapter {
  type: 'discord';
  broadcast(
    message: IAlertBroadcast,
    options: { signal: AbortSignal }
  ): Promise<AlertSendResult>;
  /** Configured and the bot token not refused. */
  available(): boolean;
  /** Posts a test mention of the account in the alerts channel. */
  sendTest(userId: string): Promise<AlertSendResult>;
  /** Whether the account is in the server; null when it cannot be told. */
  isMember(userId: string): Promise<boolean | null>;
  /**
   * Turns an OAuth code into the account. The access token is used once and
   * dropped. Throws `DiscordError`.
   */
  identify(code: string): Promise<IDiscordIdentity>;
}

export function createDiscordAdapter(
  options: {
    env?: Env;
    fetch?: typeof fetch;
    now?: () => number;
  } = {}
): IDiscordAdapter {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetch ?? ((...args) => fetch(...args));
  const now = options.now ?? Date.now;
  let tokenRefused = false;
  let pausedUntil = 0;
  let running = 0;
  const queue: (() => void)[] = [];

  const acquire = async () => {
    if (running >= MAX_CONCURRENT) {
      await new Promise<void>((resolve) => queue.push(resolve));
    } else running += 1;
  };
  // A waiter inherits the slot, so `running` only drops when nobody waits.
  const release = () => {
    const next = queue.shift();
    if (next) next();
    else running -= 1;
  };

  const request = async (
    config: IDiscordConfig,
    path: string,
    init: RequestInit
  ): Promise<IDiscordReply> => {
    const response = await fetchImpl(`${API}${path}`, {
      ...init,
      cache: 'no-store',
      redirect: 'error',
      headers: {
        'User-Agent': `DiscordBot (${config.appUrl}, 1.0)`,
        ...init.headers,
      },
    });
    const body = (await response.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    return {
      status: response.status,
      body: body ?? {},
      headers: response.headers,
    };
  };

  const botRequest = (
    config: IDiscordConfig,
    path: string,
    init: RequestInit
  ) =>
    request(config, path, {
      ...init,
      headers: {
        Authorization: `Bot ${config.botToken}`,
        ...init.headers,
      },
    });

  /** More calls with a refused token get the server's IP banned. */
  const refuseToken = () => {
    tokenRefused = true;
    console.warn('[alerts] discord disabled 401');
  };

  /** Outcome of a post that did not succeed. */
  const failure = (reply: IDiscordReply): AlertSendResult => {
    const code = Number(reply.body.code);
    if (reply.status === 401) {
      refuseToken();
      return 'deferred';
    }
    if (reply.status === 429) {
      const seconds = Number(
        reply.body.retry_after ?? reply.headers.get('retry-after')
      );
      const afterMs = Math.ceil((seconds > 0 ? seconds : 5) * 1000);
      if (reply.body.global) pausedUntil = now() + afterMs;
      return { retry: true, afterMs, code: 'discord-429' };
    }
    if (
      CONFIG_CODES.includes(code) ||
      reply.status === 403 ||
      reply.status === 404
    ) {
      console.warn(
        `[alerts] discord: o bot não consegue postar no canal (HTTP ${reply.status}, código ${code || '?'}). ` +
          'Confira DISCORD_CHANNEL_ID e as permissões Ver canal e Enviar mensagens.'
      );
      return { retry: true, code: 'discord-config' };
    }
    return {
      retry: true,
      code: `discord-${reply.status}${code ? `-${code}` : ''}`,
    };
  };

  const post = async (
    content: string,
    users: string[],
    signal: AbortSignal,
    dedupeKey?: string
  ): Promise<AlertSendResult> => {
    const config = discordConfig(env);
    if (!config || tokenRefused) return 'deferred';
    await acquire();
    try {
      // The dispatcher may have given up while this waited for a slot.
      if (signal.aborted) return { retry: true, code: 'timeout' };
      if (tokenRefused) return 'deferred';
      const wait = pausedUntil - now();
      if (wait > 0) return { retry: true, afterMs: wait, code: 'discord-429' };
      const reply = await botRequest(
        config,
        `/channels/${config.channelId}/messages`,
        {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content,
            // Nothing but these accounts, whatever the text says.
            allowed_mentions: { parse: [], users },
            flags: SUPPRESS_EMBEDS,
            ...(dedupeKey ? { nonce: dedupeKey, enforce_nonce: true } : {}),
          }),
        }
      );
      return reply.status >= 200 && reply.status < 300
        ? 'sent'
        : failure(reply);
    } catch {
      return { retry: true, code: signal.aborted ? 'timeout' : 'network' };
    } finally {
      release();
    }
  };

  const members = new Map<string, { at: number; value: boolean }>();

  const isMember = async (userId: string): Promise<boolean | null> => {
    const config = discordConfig(env);
    if (!config?.guildId || tokenRefused || !snowflake(userId)) return null;
    const cached = members.get(userId);
    if (cached && now() - cached.at < MEMBER_CACHE_MS) return cached.value;
    try {
      // Needs no privileged intent (only listing members does).
      const reply = await botRequest(
        config,
        `/guilds/${config.guildId}/members/${userId}`,
        { method: 'GET', signal: AbortSignal.timeout(MEMBER_TIMEOUT_MS) }
      );
      if (reply.status === 401) refuseToken();
      const absent =
        reply.status === 404 && ABSENT_CODES.includes(Number(reply.body.code));
      if (reply.status !== 200 && !absent) return null;
      if (members.size >= 1000) members.clear();
      members.set(userId, { at: now(), value: !absent });
      return !absent;
    } catch {
      return null;
    }
  };

  const identify = async (code: string): Promise<IDiscordIdentity> => {
    const config = discordConfig(env);
    if (!config || tokenRefused) throw new DiscordError('unavailable');
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const basic = Buffer.from(
      `${config.clientId}:${config.clientSecret}`
    ).toString('base64');
    const token = await request(config, '/oauth2/token', {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: discordRedirectUri(config),
      }).toString(),
    });
    const accessToken = token.body.access_token;
    if (token.status !== 200 || typeof accessToken !== 'string') {
      throw new DiscordError(`token-${token.status}`);
    }
    const me = await request(config, '/users/@me', {
      method: 'GET',
      signal,
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const { id, username } = me.body;
    if (
      me.status !== 200 ||
      typeof id !== 'string' ||
      typeof username !== 'string'
    ) {
      throw new DiscordError(`me-${me.status}`);
    }
    return { userId: id, username };
  };

  return {
    type: 'discord',
    available: () => !tokenRefused && discordConfig(env) !== null,
    identify,
    isMember,
    sendTest: (userId) =>
      snowflake(userId)
        ? post(testContent(userId), [userId], AbortSignal.timeout(TIMEOUT_MS))
        : Promise.resolve({ retry: true, code: 'discord-user' }),
    broadcast(message, { signal }) {
      const { content, users } = discordContent(message, env);
      return post(content, users, signal, message.dedupeKey);
    },
  };
}

declare global {
  var __ifdbDiscordAdapter: IDiscordAdapter | undefined;
}

/** One per process: routes and dispatcher share the limits and the 401 flag. */
export function discordAdapter(): IDiscordAdapter {
  globalThis.__ifdbDiscordAdapter ??= createDiscordAdapter();
  return globalThis.__ifdbDiscordAdapter;
}

export function registerDiscordAlertAdapter(): void {
  if (discordConfig()) registerAlertAdapter(discordAdapter());
}
