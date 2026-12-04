import { NextResponse, type NextRequest } from 'next/server';

import { PORTAL_KEY, discardDraft } from '@/services/portal.service';
import {
  badRev,
  guard,
  portalFailure,
  readJsonObject,
  readRev,
  requireSameOrigin,
} from '../_shared';

export const dynamic = 'force-dynamic';

// POST { rev } → { portal } | 409 { current }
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

    const portal = await discardDraft(PORTAL_KEY, rev, {
      username: access.username,
    });

    return NextResponse.json({ portal });
  } catch (error) {
    return portalFailure(error);
  }
}
