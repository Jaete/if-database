import {
  bearerToken,
  createPluginLimiter,
  pluginJson,
  pluginPreflight,
} from '@/lib/alertObsidianHttp';
import { connectDB } from '@/lib/db';
import { readLimitedText } from '@/lib/readLimited';
import {
  ackDeliveries,
  findObsidianChannel,
} from '@/services/alertChannels.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createPluginLimiter(60, 1200);
const MAX_IDS = 100;

export function OPTIONS(request: Request) {
  return pluginPreflight(request);
}

export async function POST(request: Request) {
  if (!limiter.hit(request)) {
    return pluginJson(request, { error: 'Muitas tentativas.' }, 429, {
      'Retry-After': '60',
    });
  }
  const token = bearerToken(request);
  if (!token) return pluginJson(request, { error: 'Não autorizado.' }, 401);
  let ids: unknown;
  try {
    ({ ids } = JSON.parse(await readLimitedText(request, 8192)));
  } catch {
    return pluginJson(request, { error: 'Pedido inválido.' }, 400);
  }
  if (
    !Array.isArray(ids) ||
    ids.length > MAX_IDS ||
    !ids.every((id) => typeof id === 'string')
  ) {
    return pluginJson(request, { error: 'Pedido inválido.' }, 400);
  }
  try {
    await connectDB();
    const channel = await findObsidianChannel(token);
    if (!channel) {
      return pluginJson(request, { error: 'Não autorizado.' }, 401);
    }
    // Scoped to the channel of the token: other ids are ignored.
    await ackDeliveries(channel._id, ids as string[]);
    return pluginJson(request, { ok: true });
  } catch (error) {
    console.error('[alerts] ack', (error as Error).name);
    return pluginJson(request, { error: 'Erro interno' }, 500);
  }
}
