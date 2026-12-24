import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { resolveActor } from '@/services/embedActor.service';
import { getKitSheetNotes } from '@/services/kitSheetNotes.service';

export const dynamic = 'force-dynamic';

// GET → { notes }: pendings and staff notes of a class 2.0 sheet (`null` for
// other classes). For its owner and the staff; never for a visitor.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await connectDB();
    const actor = await resolveActor(id);
    if (!actor || (!actor.isOwner && !actor.isStaff)) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
    }
    return NextResponse.json({
      notes: await getKitSheetNotes(id, actor.isStaff),
    });
  } catch (error) {
    console.error('Kit sheet notes error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
