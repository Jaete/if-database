import { NextResponse } from 'next/server';
import { getPortalForEditor, PORTAL_KEY } from '@/services/portal.service';
import { isPortalOwner } from '@/lib/portalAccess';
import { guard, portalFailure } from './_shared';

export const dynamic = 'force-dynamic';

// GET → { portal: { rev, draft, published, … }, isOwner }
export async function GET() {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    const portal = await getPortalForEditor(PORTAL_KEY);
    return NextResponse.json({ portal, isOwner: isPortalOwner(access) });
  } catch (error) {
    return portalFailure(error);
  }
}
