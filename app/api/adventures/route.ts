import { NextRequest, NextResponse } from 'next/server';
import {
  adminJson,
  adventureErrorResponse,
  badOrigin,
  isSameOrigin,
  requireAdventureAdmin,
} from '@/lib/adventureHttp';
import {
  createAdventureAdmin,
  listAdventures,
} from '@/services/adventureAdmin.service';

export const dynamic = 'force-dynamic';

const param = (url: URL, key: string, max = 200) =>
  (url.searchParams.get(key) ?? '').slice(0, max);

export async function GET(request: NextRequest) {
  try {
    const access = await requireAdventureAdmin({ write: false });
    if (access instanceof NextResponse) return access;
    const url = request.nextUrl;
    const list = await listAdventures(
      {
        q: param(url, 'q'),
        status: param(url, 'status', 20),
        narrator: param(url, 'narrator', 15),
        xp: param(url, 'xp', 20),
        sort: param(url, 'sort', 20),
        page: param(url, 'page', 6),
        limit: param(url, 'limit', 4),
      },
      access.reader
    );
    return adminJson(list);
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure list error');
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const access = await requireAdventureAdmin({ write: true });
    if (access instanceof NextResponse) return access;
    const body = await request.json().catch(() => ({}));
    const topic = body?.topic;
    const title = body?.title;
    const narrator = body?.narratorForumUserId;
    if (typeof topic !== 'string' && typeof topic !== 'number') {
      return adminJson({ error: 'Informe o tópico.' }, { status: 400 });
    }
    if (title !== undefined && title !== null && typeof title !== 'string') {
      return adminJson({ error: 'Título inválido.' }, { status: 400 });
    }
    if (typeof narrator !== 'number' || !Number.isSafeInteger(narrator)) {
      return adminJson({ error: 'Informe o narrador.' }, { status: 400 });
    }
    const adventure = await createAdventureAdmin(
      {
        topic,
        ...(title !== undefined ? { title } : {}),
        narratorForumUserId: narrator,
      },
      access.actor
    );
    return adminJson({ adventure }, { status: 201 });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure create error');
  }
}
