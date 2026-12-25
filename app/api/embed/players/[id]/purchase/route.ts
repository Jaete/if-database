import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { isSameOrigin } from '@/lib/embedRequest';
import { parsePurchaseRequest, PurchaseError } from '@/lib/sheetPurchase';
import { resolveActor } from '@/services/embedActor.service';
import { getHistory } from '@/services/levelUp.service';
import { getPlayerById } from '@/services/player.service';
import { purchaseItems } from '@/services/sheetPurchase.service';

/**
 * The owner buys items from the shop straight into the sheet. No staff approval:
 * the sheet must be at the shop's place and have the gil. The client sends item
 * ids and pack counts, never prices.
 */

export const dynamic = 'force-dynamic';

/** Refusals that mean the sheet on the screen is out of date. */
const OUTDATED = ['not-in-shop', 'request-reused'];

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Set once the buyer is known to own the sheet.
  let sheetId = '';
  try {
    if (!isSameOrigin(request)) {
      throw new PurchaseError('invalid-origin', 'Origem inválida', 403);
    }
    const { id } = await params;
    await connectDB();
    const actor = await resolveActor(id);
    if (!actor) {
      throw new PurchaseError('unauthenticated', 'Não autorizado', 401);
    }
    if (!actor.isOwner) {
      throw new PurchaseError(
        'not-owner',
        'Só o dono da ficha pode comprar.',
        403
      );
    }
    sheetId = id;
    const body = await request.json().catch(() => null);
    const result = await purchaseItems(id, parsePurchaseRequest(body), {
      username: actor.username,
      forumUserId: actor.forumUserId,
      role: actor.role,
    });
    return NextResponse.json({
      ...result,
      player: await getPlayerById(id),
      history: await getHistory(id),
    });
  } catch (error) {
    if (error instanceof PurchaseError) {
      const current =
        sheetId && OUTDATED.includes(error.code)
          ? {
              player: await getPlayerById(sheetId),
              history: await getHistory(sheetId),
            }
          : {};
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          ...error.details,
          ...current,
        },
        { status: error.status }
      );
    }
    console.error('Sheet purchase error:', error);
    return NextResponse.json(
      { error: 'Erro interno', code: 'internal' },
      { status: 500 }
    );
  }
}
