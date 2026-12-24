import { NextResponse } from 'next/server';
import { getPortalForEditor } from '@/services/portal.service';
import { HOME_KEY, HOME_KIND } from '@/services/homeContent.service';
import { guard, portalFailure } from '@/app/api/portal/_shared';

export const dynamic = 'force-dynamic';

// GET → { home: { rev, draft, published, … } }
export async function GET() {
  try {
    const access = await guard();
    if (access instanceof NextResponse) return access;
    const home = await getPortalForEditor(HOME_KEY, HOME_KIND);
    return NextResponse.json({ home });
  } catch (error) {
    return portalFailure(error);
  }
}
