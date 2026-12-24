import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { isSameOrigin } from '@/lib/embedRequest';
import { OWN_SHEET_MESSAGE } from '@/lib/sheetAccess';
import { resolveActor } from '@/services/embedActor.service';
import { getPlayerById } from '@/services/player.service';
import { LevelUpError, auditActor } from '@/services/levelUp.service';
import {
  answerKitPicks,
  getKitPending,
  getKitStaffOptions,
} from '@/services/levelUpKit.service';
import {
  PendingPickError,
  answerOwnerPicks,
  getPendingPicks,
  parseAnswers,
} from '@/services/pendingPicks.service';

/**
 * Escolhas pendentes da ficha embutida: as concessões de talento (`oneOf`) e as
 * características com escolha que abriram num nível já alcançado e nunca foram
 * respondidas (a ficha passou do nível antes de a escolha existir).
 *
 * Duas portas, e o servidor confere tudo nas duas:
 *   - o DONO responde aqui, POST, e a escolha é gravada na hora. Opção travada
 *     (pré-requisito não cumprido) é recusada.
 *   - a STAFF não passa por esta rota: edita pelo modo de edição da ficha (PUT
 *     do embed), onde a escolha entra no rascunho e a opção travada exige
 *     motivo, que vai para a auditoria.
 */

export const dynamic = 'force-dynamic';

const fail = (error: unknown) => {
  if (error instanceof PendingPickError || error instanceof LevelUpError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status }
    );
  }
  console.error('Pending picks error:', error);
  return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
};

// GET → { grants, features, kit }: as opções de cada escolha pendente, com a
// trava de pré-requisito e o motivo. Para o dono e para a staff da ficha.
// `kit` (class 2.0, `null` otherwise) takes `?archetype=<id>` to preview.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await connectDB();
    const actor = await resolveActor(id);
    if (!actor || (!actor.isOwner && !actor.isStaff)) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
    }
    const archetype = request.nextUrl.searchParams.get('archetype');
    // `?view=staff`: the whole catalog of a class 2.0, for the staff edit.
    if (request.nextUrl.searchParams.get('view') === 'staff') {
      return NextResponse.json({
        staff: await getKitStaffOptions(id, actor, archetype),
      });
    }
    const picks = await getPendingPicks(id);
    return NextResponse.json({
      ...picks,
      kit: await getKitPending(id, actor, archetype),
    });
  } catch (error) {
    return fail(error);
  }
}

// POST { grants: [{ grant, names }], features: [{ feature, value }] } → { player }
// Class 2.0: POST { techniques: [...], choices: [...] } → { player }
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
    if (!actor.isOwner) {
      return NextResponse.json(
        {
          error: actor.isStaff
            ? 'A staff responde pelo modo de edição da ficha.'
            : actor.hasStaffRole
              ? OWN_SHEET_MESSAGE
              : 'Só o dono da ficha pode responder.',
        },
        { status: 403 }
      );
    }
    const body = await request.json().catch(() => ({}));
    if (body?.techniques || body?.choices) {
      await answerKitPicks(id, body, actor);
    } else {
      await answerOwnerPicks(id, parseAnswers(body), auditActor(actor));
    }
    return NextResponse.json({ player: await getPlayerById(id) });
  } catch (error) {
    return fail(error);
  }
}
