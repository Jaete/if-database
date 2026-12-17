import { NextResponse } from 'next/server';
import {
  adminJson,
  adventureErrorResponse,
  requireAdventureAdmin,
} from '@/lib/adventureHttp';
import { listNarratorOptions } from '@/services/adventureAdmin.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const access = await requireAdventureAdmin({ write: false });
    if (access instanceof NextResponse) return access;
    return adminJson({ narrators: await listNarratorOptions(access.reader) });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure narrators error');
  }
}
