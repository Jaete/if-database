import { NextRequest, NextResponse } from 'next/server';
import {
  adminJson,
  adventureErrorResponse,
  badTopic,
  parseTopicId,
  requireAdventureAdmin,
} from '@/lib/adventureHttp';
import { listCandidatesAdmin } from '@/services/adventureAdmin.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    // The candidate list is built for a linked actor, so it needs write access.
    const access = await requireAdventureAdmin({ write: true });
    if (access instanceof NextResponse) return access;
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    const q = (request.nextUrl.searchParams.get('q') ?? '').slice(0, 100);
    return adminJson({
      candidates: await listCandidatesAdmin(topicId, access.actor, q),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure candidates error');
  }
}
