import { NextResponse } from 'next/server';
import { listRevisions, PORTAL_KEY } from '@/services/portal.service';
import { guard, portalFailure } from '../_shared';

export const dynamic = 'force-dynamic';

// GET → { revisions: [{ id, at, by, action, rev }] } (metadata only)
export async function GET() {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    return NextResponse.json({ revisions: await listRevisions(PORTAL_KEY) });
  } catch (error) {
    return portalFailure(error);
  }
}
