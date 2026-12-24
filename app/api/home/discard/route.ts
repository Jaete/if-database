import { NextResponse, type NextRequest } from 'next/server';
import { discardDraft } from '@/services/portal.service';
import { HOME_KEY, HOME_KIND } from '@/services/homeContent.service';
import {
  badRev,
  guard,
  portalFailure,
  readJsonObject,
  readRev,
  requireSameOrigin,
} from '@/app/api/portal/_shared';

export const dynamic = 'force-dynamic';

// POST { rev } → { home } | 409 { current }
export async function POST(request: NextRequest) {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    const refused = requireSameOrigin(request);
    if (refused) return refused;

    const body = await readJsonObject(request);
    if (body instanceof NextResponse) return body;
    const rev = readRev(body);
    if (rev === null) return badRev();

    const home = await discardDraft(
      HOME_KEY,
      rev,
      { username: access.username },
      HOME_KIND
    );
    return NextResponse.json({ home });
  } catch (error) {
    return portalFailure(error);
  }
}
