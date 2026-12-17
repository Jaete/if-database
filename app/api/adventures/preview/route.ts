import { NextRequest, NextResponse } from 'next/server';
import {
  adminJson,
  adventureErrorResponse,
  requireAdventureAdmin,
} from '@/lib/adventureHttp';
import { previewTopicTitle } from '@/services/adventureAdmin.service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const access = await requireAdventureAdmin({ write: false });
    if (access instanceof NextResponse) return access;
    const topic = (request.nextUrl.searchParams.get('topic') ?? '').slice(
      0,
      300
    );
    return adminJson(await previewTopicTitle(topic, access.reader));
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure preview error');
  }
}
