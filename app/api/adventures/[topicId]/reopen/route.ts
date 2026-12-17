import { NextRequest, NextResponse } from 'next/server';
import {
  adminJson,
  adventureErrorResponse,
  badOrigin,
  badTopic,
  isSameOrigin,
  parseTopicId,
  requireAdventureAdmin,
} from '@/lib/adventureHttp';
import { reopenAdventureAdmin } from '@/services/adventureAdmin.service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ topicId: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    if (!isSameOrigin(request)) return badOrigin();
    const access = await requireAdventureAdmin({ write: true });
    if (access instanceof NextResponse) return access;
    const topicId = parseTopicId((await params).topicId);
    if (!topicId) return badTopic();
    return adminJson({
      adventure: await reopenAdventureAdmin(topicId, access.actor),
    });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure reopen error');
  }
}
