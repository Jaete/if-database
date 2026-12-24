import { NextRequest } from 'next/server';
import { forumCorsResponse, forumCorsOptions } from '@/lib/cors';
import { createFixedWindowLimiter } from '@/lib/fixedWindowLimiter';
import { clientIp } from '@/lib/clientIp';
import {
  resolveForumUser,
  readForumProfile,
} from '@/services/forumAuth.service';

// Passive registration: the forum-side script calls this when a logged-in
// member is new to the browser, their name, avatar or groups change, and once a
// day (tracked via localStorage), so
// members get a viewer account here just from using the forum — no SSO
// ticket, no session cookie, nothing set on this domain. The request is
// unauthenticated, so only its id is used: name and avatar come from the public
// profile page, and accounts with a password or a staff role are refused. The
// narrator role is synced from the groups the server itself reads on the forum.
const WINDOW_MS = 10 * 60_000;
// The script calls this about once a day per member, so these are generous.
const perIp = createFixedWindowLimiter(20, WINDOW_MS);
// Every accepted call reads a forum page; this holds even if the IP is spoofed.
const overall = createFixedWindowLimiter(300, WINDOW_MS);

export async function OPTIONS(request: NextRequest) {
  return forumCorsOptions(request.headers.get('origin'));
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');

  if (!perIp.hit(clientIp(request)) || !overall.hit('all')) {
    return forumCorsResponse({ error: 'muitas_tentativas' }, origin, 429);
  }

  try {
    const { forumUserId } = await request.json();

    const id = Number(forumUserId);
    if (!Number.isInteger(id) || id <= 0) {
      return forumCorsResponse({ error: 'ID inválido' }, origin, 400);
    }

    const profile = await readForumProfile(id);
    if (!profile) {
      return forumCorsResponse({ error: 'perfil_ilegivel' }, origin, 502);
    }

    const result = await resolveForumUser(
      { username: profile.username, forumUserId: id },
      profile.avatarUrl
    );

    if (!result.success) {
      return forumCorsResponse({ error: result.error }, origin, 409);
    }

    return forumCorsResponse({ success: true }, origin);
  } catch (error) {
    console.error('Forum collect error:', error);
    return forumCorsResponse(
      { error: 'Erro interno do servidor' },
      origin,
      500
    );
  }
}
