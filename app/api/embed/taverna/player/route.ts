// The dice player and rivals for the embedded tavern. Only the forum account
// named by the request (and backed by its embed cookie) is ever read; anybody
// else is a guest. The app session is never used here.
import { NextResponse } from 'next/server';
import { getTavernEmbedAccount } from '@/services/tavernEmbed.service';
import {
  loadDiceRivals,
  loadTavernPlayer,
} from '@/services/tavernPlayer.service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { player, city } = await loadTavernPlayer(() =>
    getTavernEmbedAccount(request)
  );
  const rivals = await loadDiceRivals(city);
  return NextResponse.json(
    { player, rivals },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
