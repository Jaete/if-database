import { NextResponse, type NextRequest } from 'next/server';
import { PORTAL_KEY, restoreRevision } from '@/services/portal.service';
import {
  badRev,
  guard,
  portalFailure,
  readJsonObject,
  readRev,
  requireSameOrigin,
} from '../../../_shared';

export const dynamic = 'force-dynamic';

// POST { rev } → { portal }: copies the revision into the draft (not live).
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    const refused = requireSameOrigin(request);
    if (refused) return refused;

    const body = await readJsonObject(request);
    if (body instanceof NextResponse) return body;
    const rev = readRev(body);
    if (rev === null) return badRev();

    const { id } = await params;
    const portal = await restoreRevision(PORTAL_KEY, id, rev, {
      username: access.username,
    });
    return NextResponse.json({ portal });
  } catch (error) {
    return portalFailure(error);
  }
}
