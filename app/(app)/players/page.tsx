import { connectDB } from '@/lib/db';
import { getAllPlayers } from '@/services/player.service';
import { getReservedArchetypeIds } from '@/services/classArchetypes.service';
import { getAuthorizedSession } from '@/services/auth.service';
import { redactPlayer } from '@/db/players/redact';
import PlayersPageClient from './PlayersPageClient';
import IPlayer from '@/db/players/player';
import { isStaff } from '@/lib/roles';

export const dynamic = 'force-dynamic';

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ ficha?: string | string[] }>;
}) {
  const { ficha } = await searchParams;
  let serialized: IPlayer[] = [];
  try {
    await connectDB();
    const players = await getAllPlayers();
    const session = await getAuthorizedSession();
    const staff = !!session && isStaff(session.role);
    const reserved = staff ? undefined : await getReservedArchetypeIds();
    // Rascunho e estado de criação só para a staff.
    serialized = JSON.parse(JSON.stringify(players)).map((p: IPlayer) =>
      redactPlayer(p, staff, reserved)
    );
  } catch (error) {
    console.error('Failed to load players:', error);
  }
  return (
    <PlayersPageClient
      initialPlayers={serialized}
      initialSelectedSlug={typeof ficha === 'string' ? ficha : undefined}
    />
  );
}
