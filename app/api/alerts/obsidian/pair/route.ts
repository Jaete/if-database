import { alertHub } from '@/lib/alertHub';
import {
  bearerToken,
  createPluginLimiter,
  pluginJson,
  pluginPreflight,
} from '@/lib/alertObsidianHttp';
import { connectDB } from '@/lib/db';
import { BodyTooLargeError, readLimitedText } from '@/lib/readLimited';
import {
  AlertChannelError,
  consumePairing,
  createObsidianChannel,
  findObsidianChannel,
  removeChannel,
} from '@/services/alertChannels.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createPluginLimiter(10, 60);

const tooMany = (request: Request) =>
  pluginJson(request, { error: 'Muitas tentativas. Aguarde um minuto.' }, 429, {
    'Retry-After': '60',
  });

export function OPTIONS(request: Request) {
  return pluginPreflight(request);
}

/** Trades a pairing code for the device token. */
export async function POST(request: Request) {
  if (!limiter.hit(request)) return tooMany(request);
  let code: unknown;
  let deviceName: unknown;
  try {
    ({ code, deviceName } = JSON.parse(await readLimitedText(request, 2048)));
  } catch (error) {
    const large = error instanceof BodyTooLargeError;
    return pluginJson(
      request,
      { error: 'Pedido inválido.' },
      large ? 413 : 400
    );
  }
  if (typeof code !== 'string' || !code.trim() || code.length > 64) {
    return pluginJson(request, { error: 'Pedido inválido.' }, 400);
  }
  try {
    await connectDB();
    const forumUserId = await consumePairing(code);
    if (forumUserId === null) {
      return pluginJson(
        request,
        { error: 'Código inválido ou expirado.' },
        400
      );
    }
    const { token } = await createObsidianChannel(
      forumUserId,
      typeof deviceName === 'string' ? deviceName : ''
    );
    return pluginJson(request, { token });
  } catch (error) {
    if (error instanceof AlertChannelError && error.code === 'limit') {
      return pluginJson(
        request,
        { error: 'Esta conta já tem 3 aparelhos. Remova um para continuar.' },
        409
      );
    }
    console.error('[alerts] pair', (error as Error).name);
    return pluginJson(request, { error: 'Erro interno' }, 500);
  }
}

/** A device removes itself ("desconectar"), freeing its slot. */
export async function DELETE(request: Request) {
  if (!limiter.hit(request)) return tooMany(request);
  const token = bearerToken(request);
  try {
    if (token) await connectDB();
    const channel = token ? await findObsidianChannel(token) : null;
    if (!channel) {
      return pluginJson(request, { error: 'Não autorizado.' }, 401);
    }
    await removeChannel(channel.forumUserId, String(channel._id));
    alertHub().closeChannel(String(channel._id));
    return pluginJson(request, { ok: true });
  } catch (error) {
    console.error('[alerts] unpair', (error as Error).name);
    return pluginJson(request, { error: 'Erro interno' }, 500);
  }
}
