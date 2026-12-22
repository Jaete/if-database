import { alertHub } from '@/lib/alertHub';
import {
  bearerToken,
  createPluginLimiter,
  pluginCorsHeaders,
  pluginJson,
  pluginPreflight,
} from '@/lib/alertObsidianHttp';
import { connectDB } from '@/lib/db';
import { findObsidianChannel } from '@/services/alertChannels.service';
import {
  getDeviceStatus,
  listDeviceAlerts,
} from '@/services/alertObsidian.service';

// Server-sent events for the Obsidian plugin (read with fetch, so the token
// stays in the Authorization header). Events: `ready`, `alerts`, `revoked`.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PING_MS = 25_000;
const limiter = createPluginLimiter(20, 600);

export function OPTIONS(request: Request) {
  return pluginPreflight(request);
}

export async function GET(request: Request) {
  const refuse = (error: string, status: number, retryAfter?: number) =>
    pluginJson(
      request,
      { error },
      status,
      retryAfter ? { 'Retry-After': String(retryAfter) } : {}
    );
  if (!limiter.hit(request)) {
    return refuse('Muitas tentativas.', 429, 60);
  }
  const token = bearerToken(request);
  if (!token) return refuse('Não autorizado.', 401);

  let channel;
  try {
    await connectDB();
    channel = await findObsidianChannel(token);
  } catch (error) {
    console.error('[alerts] stream', (error as Error).name);
    return refuse('Erro interno', 500);
  }
  if (!channel) return refuse('Não autorizado.', 401);
  const channelId = channel._id;
  const tokenHash = channel.obsidian!.tokenHash;

  const encoder = new TextEncoder();
  const sent = new Set<string>();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let done = false;
  let backlog = true;
  let running = false;
  let again = false;
  let remove: (() => void) | null = null;

  const cleanup = () => {
    if (done) return;
    done = true;
    if (timer) clearInterval(timer);
    remove?.();
    request.signal.removeEventListener('abort', cleanup);
    try {
      controller?.close();
    } catch {
      // Already closed.
    }
  };
  const write = (text: string) => {
    if (done) return;
    try {
      controller?.enqueue(encoder.encode(text));
    } catch {
      cleanup();
    }
  };
  const event = (name: string, data: unknown) =>
    write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);

  /** Rechecks the device before every read: it may be removed or paused. */
  const pump = async () => {
    again = true;
    if (running) return;
    running = true;
    try {
      while (again && !done) {
        again = false;
        const status = await getDeviceStatus(channelId, tokenHash);
        if (status === null) {
          event('revoked', {});
          cleanup();
        } else if (status === 'active') {
          const items = await listDeviceAlerts(channelId, [...sent]);
          if (done) break;
          if (items.length) {
            for (const item of items) sent.add(item.id);
            event('alerts', { backlog, items });
          }
          backlog = false;
        }
      }
    } catch (error) {
      // The next ping tries again.
      console.warn('[alerts] stream', (error as Error).name);
    } finally {
      running = false;
    }
  };

  remove = alertHub().add(String(channelId), {
    wake: () => void pump(),
    close: () => {
      event('revoked', {});
      cleanup();
    },
  });
  if (!remove) return refuse('Muitas conexões.', 503, 30);

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      if (request.signal.aborted) return cleanup();
      request.signal.addEventListener('abort', cleanup);
      event('ready', {});
      timer = setInterval(() => {
        write(': ping\n\n');
        void pump();
      }, PING_MS);
      void pump();
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      ...pluginCorsHeaders(request),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
