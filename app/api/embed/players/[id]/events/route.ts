import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { createFixedWindowLimiter } from '@/lib/fixedWindowLimiter';
import { sheetEvents } from '@/lib/sheetEvents';
import { getSheetState } from '@/services/sheetAlerts.service';

// Server-sent events for one sheet in creation: `status` with `{ status }` on
// connect and whenever a sheet of its owner changes state. Nothing else goes
// out, and the state is already public on the sheet. Same origin only.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PING_MS = 25_000;
const RETRY_MS = 5000;
const LIMIT_PER_MINUTE = 20;
const limiter = createFixedWindowLimiter(LIMIT_PER_MINUTE, 60_000);

const clientIp = (request: NextRequest) =>
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
  request.headers.get('x-real-ip') ||
  'unknown';

const answer = (status: number, error?: string) =>
  new Response(error ? JSON.stringify({ error }) : null, {
    status,
    headers: {
      ...(error ? { 'Content-Type': 'application/json' } : {}),
      'Cache-Control': 'no-store',
      ...(status === 429 || status === 503 ? { 'Retry-After': '30' } : {}),
    },
  });

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/i.test(id)) return answer(400, 'Ficha inválida.');
  if (!limiter.hit(clientIp(request)))
    return answer(429, 'Muitas requisições.');

  let owner: number;
  try {
    await connectDB();
    const sheet = await getSheetState(id);
    if (!sheet) return answer(404, 'Ficha não encontrada.');
    // Nobody to follow, or nothing left to wait for (no status: old sheet).
    if (
      !sheet.ownerForumUserId ||
      !sheet.status ||
      sheet.status === 'approved'
    ) {
      return answer(204);
    }
    owner = sheet.ownerForumUserId;
  } catch (error) {
    console.error('Sheet events error:', error);
    return answer(500, 'Erro interno');
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};
  let send = (text: string) => {
    void text;
  };
  const push = async () => {
    try {
      const sheet = await getSheetState(id);
      if (!sheet) return;
      const data = JSON.stringify({ status: sheet.status ?? 'approved' });
      send(`event: status\ndata: ${data}\n\n`);
    } catch (error) {
      console.error('Sheet events read error:', error);
    }
  };
  const unsubscribe = sheetEvents().subscribeUser(owner, [owner], () => {
    void push();
  });
  if (!unsubscribe) return answer(503, 'Muitas conexões.');

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let pingTimer: ReturnType<typeof setInterval> | null = null;
      let done = false;
      cleanup = () => {
        if (done) return;
        done = true;
        if (pingTimer) clearInterval(pingTimer);
        unsubscribe();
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
      send(`retry: ${RETRY_MS}\n\n`);
      // Read after subscribing: no change falls in between.
      void push();
      pingTimer = setInterval(() => send(': ping\n\n'), PING_MS);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
