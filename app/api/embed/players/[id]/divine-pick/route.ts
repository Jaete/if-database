import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { isSameOrigin } from '@/lib/embedRequest';
import { resolveActor } from '@/services/embedActor.service';
import { getPlayerById } from '@/services/player.service';
import { auditActor } from '@/services/levelUp.service';
import {
  DivineTraitError,
  chooseDivineProficiency,
} from '@/services/divineTrait.service';

export const dynamic = 'force-dynamic';

// POST { skill } → { player }. The proficiency of the deity's "X ou Y" trait:
// the owner picks it once, the staff may change it.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: 'Origem inválida' }, { status: 403 });
    }
    const { id } = await params;
    await connectDB();
    const actor = await resolveActor(id);
    if (!actor || (!actor.isOwner && !actor.isStaff)) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
    }
    const body = await request.json().catch(() => ({}));
    await chooseDivineProficiency(id, String(body?.skill ?? ''), {
      ...auditActor(actor),
      isStaff: actor.isStaff,
    });
    return NextResponse.json({ player: await getPlayerById(id) });
  } catch (error) {
    if (error instanceof DivineTraitError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error('Divine pick error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
