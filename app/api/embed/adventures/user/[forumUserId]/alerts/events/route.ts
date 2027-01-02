import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  forumCorsOptions,
  forumCorsResponse,
  forumOriginHeaders,
} from '@/lib/cors';
import { createFixedWindowLimiter } from '@/lib/fixedWindowLimiter';
import { adventureEvents } from '@/lib/adventureEvents';
import { getAlertStateForUser } from '@/services/adventureAlerts.service';
import { sheetEvents } from '@/lib/sheetEvents';
import { getSheetAlertStateForUser } from '@/services/sheetAlerts.service';

// Server-sent events for one forum user's alerts: `changed` means "read
// /alerts again". No payload. Public and cookie-less; CORS only FORUM_ORIGIN.
// The topics are fixed at connect time: an adventure joined later is picked
// up when the script reconnects or reads /alerts again. The user's own sheets
// changing state (sent, approved, returned) are heard too.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const METHODS = 'GET, OPTIONS';
const PING_MS = 25_000;
const RETRY_MS = 5000;
const LIMIT_PER_MINUTE = 20;
const limiter = createFixedWindowLimiter(LIMIT_PER_MINUTE, 60_000);

const clientIp = (request: NextRequest) =>
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
  request.headers.get('x-real-ip') ||
  'unknown';

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'), METHODS);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ forumUserId: string }> }
) {
  const origin = request.headers.get('origin');
  const raw = (await params).forumUserId;
  if (!/^[1-9]\d{0,8}$/.test(raw)) {
    return forumCorsResponse(
      { error: 'Usuário inválido.' },
      origin,
      400,
      METHODS
    );
  }

  if (!limiter.hit(clientIp(request))) {
    return new Response(JSON.stringify({ error: 'Muitas requisições.' }), {
      status: 429,
      headers: {
        ...forumOriginHeaders(origin, METHODS),
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Retry-After': '30',
      },
    });
  }

  let topicIds: number[];
  try {
    await connectDB();
    const [state, sheets] = await Promise.all([
      getAlertStateForUser(Number(raw)),
      getSheetAlertStateForUser(Number(raw)),
    ]);
    // No active adventure and no sheet under review: no stream (a 204 closes
    // the EventSource).
    if (!state.live && !sheets.live) {
      return new Response(null, {
        status: 204,
        headers: {
          ...forumOriginHeaders(origin, METHODS),
          'Cache-Control': 'no-store',
        },
      });
    }
    topicIds = state.topicIds;
  } catch (error) {
    console.error('Adventure alerts events error:', error);
    return forumCorsResponse({ error: 'Erro interno' }, origin, 500, METHODS);
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};
  let send = (text: string) => {
    void text;
  };
  const changed = () => send('event: changed\ndata: {}\n\n');
  const offAdventures = adventureEvents().subscribeUser(
    Number(raw),
    topicIds,
    changed
  );
  const offSheets =
    offAdventures &&
    sheetEvents().subscribeUser(Number(raw), [Number(raw)], changed);
  if (!offAdventures || !offSheets) {
    offAdventures?.();
    return new Response(JSON.stringify({ error: 'Muitas conexões.' }), {
      status: 503,
      headers: {
        ...forumOriginHeaders(origin, METHODS),
        'Content-Type': 'application/json',
        'Retry-After': '30',
      },
    });
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let pingTimer: ReturnType<typeof setInterval> | null = null;
      let done = false;
      cleanup = () => {
        if (done) return;
        done = true;
        if (pingTimer) clearInterval(pingTimer);
        offAdventures();
        offSheets();
        request.signal.removeEventListener('abort', cleanup);
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };
      send = (text) => {
        if (done) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      if (request.signal.aborted) {
        cleanup();
        return;
      }
      request.signal.addEventListener('abort', cleanup);
      send(`retry: ${RETRY_MS}\nevent: ready\ndata: {}\n\n`);
      pingTimer = setInterval(() => send(': ping\n\n'), PING_MS);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      ...forumOriginHeaders(origin, METHODS),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
