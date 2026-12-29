/** Shared by the routes of a sheet's summons: who is calling and errors. */
import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  getSheetOwner,
  PlayerSummonError,
} from '@/services/playerSummon.service';
import { canModerateSheets } from './roles';
import { OWN_SHEET_EDIT_MESSAGE, UNLINKED_EDIT_MESSAGE } from './sheetAccess';

export const summonJson = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

function errorResponse(error: unknown) {
  if (error instanceof PlayerSummonError) {
    return summonJson({ error: error.message }, error.status);
  }
  if (error instanceof SyntaxError) {
    return summonJson({ error: 'Envio inválido.' }, 400);
  }
  console.error('Player summon route error:', error);
  return summonJson({ error: 'Erro interno' }, 500);
}

/** A public read; `isStaff` decides what it may show. */
export async function readSummons(
  handler: (isStaff: boolean) => Promise<unknown>
): Promise<NextResponse> {
  try {
    await connectDB();
    const session = await getAuthorizedSession();
    return summonJson(await handler(canModerateSheets(session?.role)));
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * A write on the sheet `slug`: staff, with a linked forum account, and never on
 * their own sheet (the same guard as `/api/players/[slug]`).
 */
export async function writeSummons(
  slug: string,
  handler: (username: string) => Promise<unknown>,
  status = 200
): Promise<NextResponse> {
  try {
    await connectDB();
    const session = await getAuthorizedSession();
    if (!session || !canModerateSheets(session.role)) {
      return summonJson({ error: 'Não autorizado' }, 403);
    }
    if (typeof session.forumUserId !== 'number') {
      return summonJson({ error: UNLINKED_EDIT_MESSAGE }, 403);
    }
    if ((await getSheetOwner(slug)) === session.forumUserId) {
      return summonJson({ error: OWN_SHEET_EDIT_MESSAGE }, 403);
    }
    return summonJson(await handler(session.username), status);
  } catch (error) {
    return errorResponse(error);
  }
}
