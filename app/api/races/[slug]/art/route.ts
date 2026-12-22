import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { guardedJsonBody, routeError } from '@/lib/raceDocRoute';
import { convertRaceArt, RaceDocError } from '@/services/raceDoc.service';

export const runtime = 'nodejs';

/**
 * Converts ONE external (public https) race image into a stored one.
 * Body: `{ where: 'race'|'sub:<slug>'|'evo:<slug>', url }`.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const guarded = await guardedJsonBody(
      request,
      16 * 1024,
      'Corpo grande demais.'
    );
    if ('response' in guarded) return guarded.response;
    const { slug } = await params;
    await connectDB();
    const result = await convertRaceArt(
      slug,
      { where: guarded.body.where, url: guarded.body.url },
      guarded.username
    );
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof RaceDocError) {
      return routeError(e.status, e.reason, e.message, e.details);
    }
    console.error('Race art conversion error:', e);
    return routeError(500, 'internal', 'Erro interno');
  }
}
