import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { adventureErrorResponse } from '@/lib/adventureHttp';
import { listAdventuresForUser } from '@/services/adventure.service';

export const dynamic = 'force-dynamic';

/** Public list for the forum profile (public projection only). */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ forumUserId: string }> }
) {
  try {
    const raw = (await params).forumUserId;
    if (!/^[1-9]\d{0,9}$/.test(raw)) {
      return NextResponse.json({ error: 'Usuário inválido.' }, { status: 400 });
    }
    await connectDB();
    const adventures = await listAdventuresForUser(Number(raw));
    return NextResponse.json({ adventures });
  } catch (error) {
    return adventureErrorResponse(error, 'Adventure user list error');
  }
}
