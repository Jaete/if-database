import type { Metadata, Viewport } from 'next';
import { getAuthorizedSession } from '@/services/auth.service';
import {
  loadDiceRivals,
  loadTavernPlayer,
} from '@/services/tavernPlayer.service';
import DiceGame from '@/components/DiceGame';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Seis Ossos | Bestiário de Terralém',
  description: 'Um jogo de dados na mesa da taverna.',
};

// Lets the table reach the edges of a notched phone; it pads itself.
export const viewport: Viewport = {
  colorScheme: 'dark light',
  viewportFit: 'cover',
};

export default async function TavernaDadosPage() {
  const { player, city } = await loadTavernPlayer(getAuthorizedSession);
  const rivals = await loadDiceRivals(city);

  return (
    <main>
      <DiceGame player={player} rivals={rivals} />
    </main>
  );
}
