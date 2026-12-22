import { NextRequest } from 'next/server';
import {
  forumCorsOptions,
  forumCorsResponse,
  forumOriginHeaders,
} from '@/lib/cors';
import { adventureEvents } from '@/lib/adventureEvents';
import { parseTopicId } from '@/services/adventure.service';

// Server-sent events for the forum's adventure cards: `changed` means "read
// /status again". Public and cookie-less like /status, and it carries no data.
// CORS is restricted to FORUM_ORIGIN (same helper as /status).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const METHODS = 'GET, OPTIONS';
const PING_MS = 25_000;
const RETRY_MS = 5000;

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'), METHODS);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ topicId: string }> }
) {
  const origin = request.headers.get('origin');
  const topicId = parseTopicId((await params).topicId);
  if (topicId === null) {
    return forumCorsResponse(
      { error: 'Tópico inválido.' },
      origin,
      400,
      METHODS
    );
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};
  let send = (text: string) => {
    void text;
  };
  // 'posts' (post watch cache only) is not card data: skip it.
  const unsubscribe = adventureEvents().subscribe(topicId, (kind) => {
    if (kind === 'data') send('event: changed\ndata: {}\n\n');
  });
  if (!unsubscribe) {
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
