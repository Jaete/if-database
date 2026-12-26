import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { isSameOrigin } from '@/lib/embedRequest';
import { resolveActor } from '@/services/embedActor.service';
import { getPlayerById } from '@/services/player.service';
import { LevelUpError } from '@/services/levelUp.service';
import { learnSpell } from '@/services/kitSpells.service';

export const dynamic = 'force-dynamic';

// POST { spellId } → { player }. The owner of a class 2.0 sheet learns one
// catalog spell; the staff adds and removes through the edit (PUT).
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
    if (!actor) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
    }
    const body = await request.json().catch(() => ({}));
    await learnSpell(id, String(body?.spellId ?? ''), actor);
    return NextResponse.json({ player: await getPlayerById(id) });
  } catch (error) {
    if (error instanceof LevelUpError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error('Learn spell error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
